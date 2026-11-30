import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { buildPromptLesson } from './agent.config';
import { directedConfig } from './agent-evolution.plan';
import { AgentSummary } from './agent.types';
import { AgentsService } from './agents.service';

/**
 * Evolução do torneio de agentes PAPER.
 *
 * A cada rodada o ranking por score define quem sai e quem gera filhos: os
 * melhores herdam a tese/config com uma mutação pequena, os piores terços são
 * aposentados. O campeão com readiness completa congela a população — sinal de
 * que o torneio já produziu um candidato a avaliação real.
 */

export type EvolutionKind = 'auto' | 'manual';

export interface EvolutionRunResult {
  skipped?: string;
  generation: number;
  retired: string[];
  created: string[];
  champion: string | null;
  /** Mudanças dirigidas aplicadas em cada filho (auditoria). */
  changes?: Array<{ parent: string; child: string; reason: string }>;
}

const MIN_SETTLED = 20;
const MAX_ACTIVE = 10;
const MAX_CHILDREN = 2;
const MAX_RETIRED = 2;
const HOUR_MS = 60 * 60 * 1000;
const MANUAL_COOLDOWN_MS = 10 * 60 * 1000;
const WARN_CHARS = 120;

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error ?? 'erro');

@Injectable()
export class AgentEvolutionService {
  private readonly logger = new Logger(AgentEvolutionService.name);
  private readonly running = new Set<string>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly agents: AgentsService,
  ) {}

  /**
   * Roda uma geração: aposenta o terço pior, cria até 2 filhos dos melhores e
   * respeita o teto de ativos do tenant. Amostra insuficiente (<2 agentes com
   * 20+ liquidações) não altera nada.
   */
  async run(tenantId: string, kind: EvolutionKind = 'manual'): Promise<EvolutionRunResult> {
    if (this.running.has(tenantId)) {
      return {
        skipped: 'evolução já em andamento',
        generation: 0,
        retired: [],
        created: [],
        champion: null,
      };
    }
    this.running.add(tenantId);
    try {
      return await this.runInternal(tenantId, kind);
    } finally {
      this.running.delete(tenantId);
    }
  }

  private async runInternal(
    tenantId: string,
    kind: EvolutionKind,
  ): Promise<EvolutionRunResult> {
    if (kind === 'manual') {
      const last = await this.prisma.predictionEvolution.findFirst({
        where: { tenantId },
        orderBy: { createdAt: 'desc' },
      });
      if (last && Date.now() - last.createdAt.getTime() < MANUAL_COOLDOWN_MS) {
        const champion = await this.agents.champion(tenantId);
        return {
          skipped: 'evolução recente; aguarde pelo menos 10 minutos',
          generation: last.generation,
          retired: [],
          created: [],
          champion: champion?.name ?? null,
        };
      }
    }

    const agents = await this.agents.list(tenantId);
    const generation = (await this.agents.latestGeneration(tenantId)) + 1;
    const eligible = agents.filter(
      (agent) => agent.status === 'ACTIVE' && agent.settled >= MIN_SETTLED,
    );

    if (eligible.length < 2) {
      const champion = await this.agents.champion(tenantId);
      return {
        skipped: 'amostra insuficiente (mín. 20 liquidações por agente)',
        generation,
        retired: [],
        created: [],
        champion: champion?.name ?? null,
      };
    }

    const ranked = [...eligible].sort((a, b) => b.score - a.score);
    const champion = (await this.agents.champion(tenantId)) ?? ranked[0];

    // Campeão pronto para dinheiro real: congela a população (sem filhos/saídas).
    if (champion?.readiness?.ready) {
      const skipped = 'campeão pronto para avaliação real';
      await this.record(tenantId, generation, kind, ranked, [], [], champion.name, skipped);
      return { skipped, generation, retired: [], created: [], champion: champion.name };
    }

    const retired: string[] = [];
    const retiredIds = new Set<string>();
    const retireCount = Math.max(
      0,
      Math.min(MAX_RETIRED, Math.floor(ranked.length / 3), ranked.length - 1),
    );
    const worst = retireCount > 0 ? ranked.slice(-retireCount) : [];

    for (const agent of worst) {
      await this.agents.update(tenantId, agent.id, { status: 'RETIRED' });
      retired.push(agent.name);
      retiredIds.add(agent.id);
    }

    const created: string[] = [];
    const createdIds = new Set<string>();
    const changes: Array<{ parent: string; child: string; reason: string }> = [];
    const children: AgentSummary[] = [];
    const parents = ranked.slice(0, Math.min(MAX_CHILDREN, ranked.length));

    for (const parent of parents) {
      if (retiredIds.has(parent.id)) continue;
      const prompt =
        parent.kind === 'llm'
          ? buildPromptLesson(parent.prompt, {
              generation: parent.generation,
              brier: parent.brier,
              roiPct: parent.roiPct,
              worstBucket: null,
            })
          : parent.prompt;
      const parentTrades = await this.prisma.predictionAgentTrade.findMany({
        where: { agentId: parent.id, side: 'SETTLE' },
        orderBy: { createdAt: 'desc' },
        take: 80,
      });
      const directed = directedConfig(parent, parentTrades, Math.random);

      const child = await this.agents.createChild(tenantId, parent.id, {
        name: await this.childName(tenantId, parent.name, parent.generation),
        prompt,
        config: directed.config,
      });

      created.push(child.name);
      createdIds.add(child.id);
      children.push(child);
      changes.push({ parent: parent.name, child: child.name, reason: directed.reason });
    }

    // Teto de ativos: mesmo após aposentar o terço, os filhos podem estourar 10.
    const activeAfter = [
      ...agents.filter((agent) => agent.status === 'ACTIVE' && !retiredIds.has(agent.id)),
      ...children,
    ];
    const overflow = activeAfter.length - MAX_ACTIVE;

    if (overflow > 0) {
      const casualties = activeAfter
        .filter((agent) => !createdIds.has(agent.id) && agent.id !== champion?.id)
        .sort((a, b) => a.score - b.score)
        .slice(0, overflow);

      for (const agent of casualties) {
        await this.agents.update(tenantId, agent.id, { status: 'RETIRED' });
        retired.push(agent.name);
      }
    }

    await this.record(
      tenantId,
      generation,
      kind,
      ranked,
      retired,
      created,
      champion?.name ?? null,
      undefined,
      changes,
    );
    return { generation, retired, created, champion: champion?.name ?? null, changes };
  }

  /**
   * Cron: evolui uma vez por hora os tenants com agentes. A última
   * PredictionEvolution é o relógio — restart/execução manual não duplica.
   */
  @Cron('0 * * * *')
  async autoEvolve(): Promise<void> {
    if (process.env.AGENT_EVOLUTION_AUTO === 'false') return;
    if (process.env.ENABLE_CRON === 'false') return;

    try {
      const groups = await this.prisma.predictionAgent.groupBy({
        by: ['tenantId'],
        where: { status: 'ACTIVE' },
      });

      for (const group of groups) {
        const last = await this.prisma.predictionEvolution.findFirst({
          where: { tenantId: group.tenantId },
          orderBy: { createdAt: 'desc' },
        });
        if (last && Date.now() - last.createdAt.getTime() < HOUR_MS) continue;

        await this.run(group.tenantId, 'auto').catch((error) =>
          this.logger.warn(
            `evolução ${group.tenantId}: ${messageOf(error).slice(0, WARN_CHARS)}`,
          ),
        );
      }
    } catch (error) {
      this.logger.warn(`evolução auto: ${messageOf(error).slice(0, WARN_CHARS)}`);
    }
  }

  private async record(
    tenantId: string,
    generation: number,
    kind: EvolutionKind,
    ranked: AgentSummary[],
    retired: string[],
    created: string[],
    champion: string | null,
    skipped?: string,
    changes: Array<{ parent: string; child: string; reason: string }> = [],
  ): Promise<void> {
    const summary = {
      generation,
      ranked: ranked.map((agent) => ({
        name: agent.name,
        score: agent.score,
        roiPct: agent.roiPct,
        brier: agent.brier,
        settled: agent.settled,
      })),
      retired,
      created,
      champion,
      changes,
      ...(skipped ? { skipped } : {}),
    };

    await this.prisma.predictionEvolution.create({
      data: {
        tenantId,
        generation,
        kind,
        summary: summary as Prisma.InputJsonValue,
      },
    });
    }

  /** Garante nome único mesmo se a evolução for repetida após o cooldown. */
  private async childName(
    tenantId: string,
    parentName: string,
    generation: number,
  ): Promise<string> {
    const base = nextName(parentName, generation);
    let name = base;
    let suffix = 2;
    while (
      await this.prisma.predictionAgent.findFirst({
        where: { tenantId, name },
        select: { id: true },
      })
    ) {
      name = `${base} #${suffix}`;
      suffix += 1;
    }
    return name;
  }
}

/** Nome do filho sem empilhar "v2 v3": troca o sufixo de versão pelo novo. */
function nextName(name: string, generation: number): string {
  const base = name.replace(/\s+v\d+$/i, '').trim() || name;
  return `${base} v${generation + 1}`;
}
