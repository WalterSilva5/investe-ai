import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { Prisma, type PredictionTournamentRun } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { isPromisingAgent } from './agent.config';
import { AgentSummary } from './agent.types';
import { AgentRunnerService, AgentRunSummary } from './agent-runner.service';
import { AgentsService } from './agents.service';
import { AgentEvolutionService } from './agent-evolution.service';

export type TournamentStatus = 'RUNNING' | 'FOUND' | 'EXPIRED' | 'STOPPED';
export type FoundKind = 'promising' | 'ready';

export interface TournamentSessionView {
  id: string;
  status: TournamentStatus;
  durationMin: number;
  startedAt: string;
  endsAt: string;
  endedAt: string | null;
  cycles: number;
  trades: number;
  settled: number;
  bestAgent: AgentSummary | null;
  foundAgent: AgentSummary | null;
  foundKind: FoundKind | null;
  autoLoop: boolean;
  loopGeneration: number;
  maxGenerations: number;
  parentRunId: string | null;
  reason: string | null;
  summary: unknown;
  createdAt: string;
}

export interface TournamentState {
  active: TournamentSessionView | null;
  last: TournamentSessionView | null;
}

const MIN_DURATION = 1;
const MAX_DURATION = 240;
const DEFAULT_DURATION = 60;

/**
 * Busca automática do torneio.
 *
 * Diferente do cron antigo (que rodava para sempre), uma busca tem começo,
 * duração e critério de parada: termina quando encontra um agente promissor
 * (amostra ≥ 20 e métricas saudáveis) ou candidato a real (readiness completa),
 * quando o tempo acaba, ou quando o usuário manda parar. Fora de uma busca o
 * runner não roda sozinho; o botão "Rodar ciclo" continua disponível para um
 * teste pontual.
 */
@Injectable()
export class AgentTournamentService {
  private readonly logger = new Logger(AgentTournamentService.name);
  /** Evita dois ticks concorrentes da mesma sessão (start + cron). */
  private readonly ticking = new Set<string>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly agents: AgentsService,
    private readonly runner: AgentRunnerService,
    private readonly evolution: AgentEvolutionService,
  ) {}

  async state(tenantId: string): Promise<TournamentState> {
    const [active, last] = await Promise.all([
      this.prisma.predictionTournamentRun.findFirst({
        where: { tenantId, status: 'RUNNING' },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.predictionTournamentRun.findFirst({
        where: { tenantId },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    return {
      active: active ? await this.view(active) : null,
      last: last ? await this.view(last) : null,
    };
  }

  async start(
    tenantId: string,
    durationMin = DEFAULT_DURATION,
    options: { autoLoop?: boolean; maxGenerations?: number } = {},
  ): Promise<TournamentSessionView> {
    const minutes = Math.round(Number(durationMin));
    const maxGenerations = Math.round(Number(options.maxGenerations ?? 1));
    if (!Number.isFinite(minutes) || minutes < MIN_DURATION || minutes > MAX_DURATION) {
      throw new BadRequestException(
        `Duração inválida: use de ${MIN_DURATION} a ${MAX_DURATION} minutos.`,
      );
    }
    if (!Number.isFinite(maxGenerations) || maxGenerations < 1 || maxGenerations > 10) {
      throw new BadRequestException('Gerações inválidas: use de 1 a 10.');
    }

    const running = await this.prisma.predictionTournamentRun.findFirst({
      where: { tenantId, status: 'RUNNING' },
      orderBy: { createdAt: 'desc' },
    });
    if (running) return this.view(running);

    const now = new Date();
    const session = await this.prisma.predictionTournamentRun.create({
      data: {
        tenantId,
        status: 'RUNNING',
        durationMin: minutes,
        startedAt: now,
        endsAt: new Date(now.getTime() + minutes * 60_000),
        autoLoop: Boolean(options.autoLoop),
        maxGenerations,
        loopGeneration: 1,
      },
    });

    // Primeiro ciclo imediato; a página acompanha o resultado por polling.
    void this.tick(session.id).catch((error) =>
      this.logger.warn(`busca ${session.id}: ${messageOf(error).slice(0, 120)}`),
    );

    return this.view(session);
  }

  async stop(tenantId: string): Promise<TournamentSessionView | null> {
    const active = await this.prisma.predictionTournamentRun.findFirst({
      where: { tenantId, status: 'RUNNING' },
      orderBy: { createdAt: 'desc' },
    });

    if (!active) {
      const last = await this.prisma.predictionTournamentRun.findFirst({
        where: { tenantId },
        orderBy: { createdAt: 'desc' },
      });
      return last ? this.view(last) : null;
    }

    await this.complete(active, 'STOPPED', 'manual', null, null, null);
    const updated = await this.prisma.predictionTournamentRun.findUnique({
      where: { id: active.id },
    });
    return updated ? this.view(updated) : null;
  }

  /**
   * Um tick da sessão: liquida/decide/executa uma rodada e avalia se já existe
   * um agente promissor. O runner tem join: se um clique manual estiver
   * rodando, este tick espera a mesma promise em vez de duplicar trades.
   */
  async tick(sessionId: string): Promise<void> {
    const session = await this.prisma.predictionTournamentRun.findUnique({
      where: { id: sessionId },
    });
    if (!session || session.status !== 'RUNNING') return;
    if (this.ticking.has(sessionId)) return;
    this.ticking.add(sessionId);

    try {
      if (Date.now() >= session.endsAt.getTime()) {
        await this.complete(session, 'EXPIRED', 'expired', null, null, null);
        return;
      }

      const run = await this.runner.run(session.tenantId);

      // A sessão pode ter sido parada enquanto a rodada rodava.
      const current = await this.prisma.predictionTournamentRun.findUnique({
        where: { id: sessionId },
      });
      if (!current || current.status !== 'RUNNING') return;

      const summaries = await this.agents.list(session.tenantId);
      const active = summaries.filter((agent) => agent.status === 'ACTIVE');
      const champion = await this.agents.champion(session.tenantId);
      const found = this.findFound(active);
      const best = champion ?? bestByScore(active);

      if (found) {
        await this.complete(current, 'FOUND', 'found', run, found, best);
        return;
      }

      if (Date.now() >= current.endsAt.getTime()) {
        await this.complete(current, 'EXPIRED', 'expired', run, null, best);
        return;
      }

      await this.prisma.predictionTournamentRun.update({
        where: { id: sessionId },
        data: {
          cycles: { increment: 1 },
          trades: { increment: run.trades },
          settled: { increment: run.settled },
          bestAgentId: best?.id ?? null,
          summary: {
            phase: 'running',
            updatedAt: new Date().toISOString(),
            lastRun: run,
            champion: compact(best),
          } as unknown as Prisma.InputJsonValue,
        },
      });
    } catch (error) {
      this.logger.warn(`busca ${sessionId}: ${messageOf(error).slice(0, 120)}`);
    } finally {
      this.ticking.delete(sessionId);
    }
  }

  @Cron('*/1 * * * *')
  async autoTick(): Promise<void> {
    if (process.env.ENABLE_CRON === 'false') return;
    if (process.env.PREDICTION_AGENTS_AUTO === 'false') return;
    if (process.env.PREDICTION_TOURNAMENT === 'false') return;

    try {
      const sessions = await this.prisma.predictionTournamentRun.findMany({
        where: { status: 'RUNNING' },
        select: { id: true },
      });
      for (const session of sessions) {
        await this.tick(session.id);
      }
    } catch (error) {
      this.logger.warn(`auto busca: ${messageOf(error).slice(0, 120)}`);
    }
  }

  // ---------------------------------------------------------------------------
  // Avaliação e fechamento
  // ---------------------------------------------------------------------------

  private findFound(agents: AgentSummary[]): AgentSummary | null {
    const candidates = agents.filter(
      (agent) => agent.readiness?.ready || isPromisingAgent(agent),
    );
    return bestByScore(candidates);
  }

  private async complete(
    session: PredictionTournamentRun,
    status: TournamentStatus,
    reason: string,
    run: AgentRunSummary | null,
    found: AgentSummary | null,
    bestInput: AgentSummary | null,
  ): Promise<void> {
    const summaries = await this.agents.list(session.tenantId);
    const active = summaries.filter((agent) => agent.status === 'ACTIVE');
    const champion = bestInput ?? (await this.agents.champion(session.tenantId));
    const best = champion ?? bestByScore(active);
    const foundKind: FoundKind | null = found
      ? found.readiness?.ready
        ? 'ready'
        : 'promising'
      : null;

    const cycles = session.cycles + (run ? 1 : 0);
    const trades = session.trades + (run?.trades ?? 0);
    const settled = session.settled + (run?.settled ?? 0);
    const endedAt = new Date();

    const summary = {
      reason,
      foundKind,
      durationMin: session.durationMin,
      startedAt: session.startedAt.toISOString(),
      endedAt: endedAt.toISOString(),
      cycles,
      trades,
      settled,
      champion: compact(best),
      found: compact(found),
      lastRun: run,
      leaderboard: active
        .slice()
        .sort((a, b) => b.score - a.score)
        .slice(0, 5)
        .map(compact),
    };

    await this.prisma.predictionTournamentRun.update({
      where: { id: session.id },
      data: {
        status,
        endedAt,
        cycles,
        trades,
        settled,
        bestAgentId: best?.id ?? null,
        foundAgentId: found?.id ?? null,
        foundKind,
        summary: summary as Prisma.InputJsonValue,
      },
    });

    this.logger.log(
      `busca ${session.id} encerrada: ${status} (${reason}) · ` +
        `${cycles} ciclos · ${trades} trades · ${settled} liquidações · ` +
        `${found?.name ?? best?.name ?? 'sem agente'}`,
    );

    if (status === 'EXPIRED') {
      await this.startNextLoop(session);
    }
  }

  /**
   * Loop automático: ao expirar sem encontrado, roda a evolução dirigida e
   * abre uma nova sessão da mesma duração, até `maxGenerations`.
   */
  private async startNextLoop(session: PredictionTournamentRun): Promise<void> {
    if (!session.autoLoop) return;
    if (session.loopGeneration >= session.maxGenerations) return;

    try {
      const evolution = await this.evolution.run(session.tenantId, 'auto');
      const now = new Date();
      const next = await this.prisma.predictionTournamentRun.create({
        data: {
          tenantId: session.tenantId,
          status: 'RUNNING',
          durationMin: session.durationMin,
          startedAt: now,
          endsAt: new Date(now.getTime() + session.durationMin * 60_000),
          autoLoop: true,
          maxGenerations: session.maxGenerations,
          loopGeneration: session.loopGeneration + 1,
          parentRunId: session.id,
        },
      });
      this.logger.log(
        `busca ${session.id}: loop geração ${next.loopGeneration}/${next.maxGenerations} ` +
          `(${evolution.skipped ?? 'evolução ok'}) -> ${next.id}`,
      );
      void this.tick(next.id).catch((error) =>
        this.logger.warn(`loop ${next.id}: ${messageOf(error).slice(0, 120)}`),
      );
    } catch (error) {
      this.logger.warn(`loop ${session.id}: ${messageOf(error).slice(0, 120)}`);
    }
  }

  private async view(session: PredictionTournamentRun): Promise<TournamentSessionView> {
    const summaries = await this.agents.list(session.tenantId);
    const byId = new Map(summaries.map((agent) => [agent.id, agent]));
    const summary = (session.summary ?? null) as Record<string, unknown> | null;

    return {
      id: session.id,
      status: session.status as TournamentStatus,
      durationMin: session.durationMin,
      startedAt: session.startedAt.toISOString(),
      endsAt: session.endsAt.toISOString(),
      endedAt: session.endedAt ? session.endedAt.toISOString() : null,
      cycles: session.cycles,
      trades: session.trades,
      settled: session.settled,
      bestAgent: session.bestAgentId ? byId.get(session.bestAgentId) ?? null : null,
      foundAgent: session.foundAgentId ? byId.get(session.foundAgentId) ?? null : null,
      foundKind: (session.foundKind as FoundKind | null) ?? null,
      autoLoop: Boolean(session.autoLoop),
      loopGeneration: session.loopGeneration,
      maxGenerations: session.maxGenerations,
      parentRunId: session.parentRunId ?? null,
      reason: typeof summary?.reason === 'string' ? summary.reason : null,
      summary: session.summary,
      createdAt: session.createdAt.toISOString(),
    };
  }
}

function bestByScore(agents: AgentSummary[]): AgentSummary | null {
  if (!agents.length) return null;
  return agents.reduce((best, agent) => (agent.score > best.score ? agent : best));
}

function compact(agent: AgentSummary | null): Record<string, unknown> | null {
  if (!agent) return null;
  return {
    id: agent.id,
    name: agent.name,
    kind: agent.kind,
    status: agent.status,
    generation: agent.generation,
    score: agent.score,
    roiPct: agent.roiPct,
    brier: agent.brier,
    drawdownPct: agent.drawdownPct,
    winRatePct: agent.winRatePct,
    settled: agent.settled,
    trades: agent.trades,
    readiness: agent.readiness,
  };
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error ?? 'erro');
}
