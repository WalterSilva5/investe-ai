import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  Prisma,
  PredictionAgent,
  PredictionAgentDecision,
  PredictionAgentSnapshot,
  PredictionAgentTrade,
  PredictionEvolution,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { PromptRegistryService } from '../prompts/prompt-registry.service';
import {
  AGENT_INITIAL_BANKROLL,
  AGENT_PRESETS,
  buildReadiness,
  normalizeConfig,
  fitnessScore,
  presetById,
} from './agent.config';
import {
  LedgerResult,
  RecentMetrics,
  computeLedger,
  computeRecentMetrics,
} from './agent.ledger';
import {
  agentExportJson,
  agentSummaryCsv,
  decisionsCsv,
  isCsvSection,
  normalizeExportFormat,
  normalizeExportSection,
  rankingCsv,
  rankingExportJson,
  snapshotsCsv,
  stampFilename,
  tradesCsv,
} from './agent-export';
import {
  AgentConfig,
  AgentDecisionView,
  AgentDetail,
  AgentKind,
  AgentOpenPosition,
  AgentSnapshotView,
  AgentStatus,
  AgentSummary,
  AgentTradeView,
  AgentsOverview,
  CreateAgentInput,
  EvolutionView,
  UpdateAgentInput,
} from './agent.types';

/** Intervalo mínimo entre dois snapshots de equity do mesmo agente. */
const SNAPSHOT_INTERVAL_MS = 5 * 60 * 1000;

/** Limites das listas devolvidas no detalhe do agente. */
const DETAIL_TRADES = 100;
const DETAIL_SNAPSHOTS = 100;
const DETAIL_DECISIONS = 50;

/** Amostra mínima de liquidadas para o campeão ser candidato a dinheiro real. */

const AGENT_STATUSES: AgentStatus[] = ['ACTIVE', 'PAUSED', 'RETIRED'];

interface NewAgentData {
  name: string;
  kind: AgentKind;
  prompt: string;
  config: AgentConfig;
  generation: number;
  parentId: string | null;
  initialBankroll: number;
}

/**
 * Torneio de agentes PAPER da mesa de previsões.
 *
 * Cada agente tem carteira, tese/prompt e configuração próprios. O serviço é a
 * fonte da verdade da leitura: o ranking sai do ledger derivado das trades
 * persistidas, não dos campos cacheados. O cache em PredictionAgent só é
 * atualizado por `recompute`/`maybeSnapshot`, chamados pelo runner.
 */
@Injectable()
export class AgentsService {
  private readonly logger = new Logger(AgentsService.name);
  /** Serializa o seed por tenant: overview + runner podem chamar juntos. */
  private readonly seeding = new Map<string, Promise<void>>();

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly prompts?: PromptRegistryService,
  ) {}

  // ---------------------------------------------------------------------------
  // Seed e leitura
  // ---------------------------------------------------------------------------

  /** Cria um agente por preset quando o tenant ainda não tem nenhum. */
  async ensureSeeded(tenantId: string): Promise<void> {
    const running = this.seeding.get(tenantId);
    if (running) return running;

    const task = this.seed(tenantId).finally(() => this.seeding.delete(tenantId));
    this.seeding.set(tenantId, task);
    return task;
  }

  private async seed(tenantId: string): Promise<void> {
    const count = await this.prisma.predictionAgent.count({ where: { tenantId } });
    if (count > 0) return;

    for (const preset of AGENT_PRESETS) {
      await this.createAgentRow(tenantId, {
        name: preset.name,
        kind: preset.kind,
        prompt: preset.prompt,
        config: preset.config,
        generation: 1,
        parentId: null,
        initialBankroll: AGENT_INITIAL_BANKROLL,
      });
    }

    this.logger.log(
      `Torneio PAPER inicializado para tenant=${tenantId}: ${AGENT_PRESETS.length} agentes`,
    );
  }

  /** Ranking completo do tenant (ledger recalculado a cada leitura). */
  async list(tenantId: string): Promise<AgentSummary[]> {
    await this.ensureSeeded(tenantId);
    return this.loadSummaries(tenantId);
  }

  /** Resumo do torneio: ranking, campeão, geração, última evolução e totais. */
  async overview(tenantId: string): Promise<AgentsOverview> {
    await this.ensureSeeded(tenantId);
    const [agents, generation, evolution] = await Promise.all([
      this.loadSummaries(tenantId),
      this.latestGeneration(tenantId),
      this.evolutionHistory(tenantId),
    ]);

    return {
      agents,
      champion: pickChampion(agents),
      generation,
      evolution,
      totals: {
        agents: agents.length,
        active: agents.filter((agent) => agent.status === 'ACTIVE').length,
        settled: agents.reduce((sum, agent) => sum + agent.settled, 0),
        trades: agents.reduce((sum, agent) => sum + agent.trades, 0),
      },
    };
  }

  /** Detalhe auditável: resumo + histórico, curva, decisões e posições abertas. */
  async detail(tenantId: string, id: string): Promise<AgentDetail> {
    const agent = await this.getRaw(tenantId, id);

    const [trades, snapshots, decisions] = await Promise.all([
      this.prisma.predictionAgentTrade.findMany({
        where: { agentId: id },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.predictionAgentSnapshot.findMany({
        where: { agentId: id },
        orderBy: { createdAt: 'desc' },
        take: DETAIL_SNAPSHOTS,
      }),
      this.prisma.predictionAgentDecision.findMany({
        where: { agentId: id },
        orderBy: { createdAt: 'desc' },
        take: DETAIL_DECISIONS,
      }),
    ]);

    const ledger = computeLedger(trades, agent.initialBankroll);
    const summary = this.buildSummary(
      agent,
      ledger,
      computeRecentMetrics(trades, agent.initialBankroll),
    );

    return {
      ...summary,
      tradeHistory: trades.slice(0, DETAIL_TRADES).map(tradeView),
      snapshots: snapshots.map(snapshotView),
      decisions: decisions.map(decisionView),
      openPositions: openPositionsView(ledger.openPositions, trades),
    };
  }

  /** Agentes ativos do tenant, prontos para o runner (com seed implícito). */
  async activeAgents(tenantId: string): Promise<PredictionAgent[]> {
    await this.ensureSeeded(tenantId);
    return this.prisma.predictionAgent.findMany({
      where: { tenantId, status: 'ACTIVE' },
      orderBy: { createdAt: 'asc' },
    });
  }

  /** Linha crua do agente; 404 quando o id não pertence ao tenant. */
  async getRaw(tenantId: string, id: string): Promise<PredictionAgent> {
    const agent = await this.prisma.predictionAgent.findFirst({
      where: { id, tenantId },
    });
    if (!agent) throw new NotFoundException(`Agente não encontrado: ${id}`);
    return agent;
  }

  // ---------------------------------------------------------------------------
  // Escrita (criação, edição e evolução)
  // ---------------------------------------------------------------------------

  /** Cria um agente (a partir de preset ou livre) com snapshot inicial. */
  async create(tenantId: string, input: CreateAgentInput): Promise<AgentSummary> {
    const preset = input.presetId ? presetById(input.presetId) : undefined;
    if (input.presetId && !preset) {
      throw new BadRequestException(`Preset de agente desconhecido: ${input.presetId}`);
    }

    const kind = input.kind ?? preset?.kind ?? 'quant';
    const config = normalizeConfig(kind, {
      ...(preset?.config ?? {}),
      ...(input.config ?? {}),
    });

    const created = await this.createAgentRow(tenantId, {
      name: sanitizeText(input.name, preset?.name ?? `Agente ${kind}`),
      kind,
      prompt: sanitizeText(input.prompt, preset?.prompt ?? ''),
      config,
      generation: 1,
      parentId: null,
      initialBankroll: bankrollOf(input.initialBankroll, AGENT_INITIAL_BANKROLL),
    });

    return this.buildSummary(
      created,
      computeLedger([], created.initialBankroll),
      computeRecentMetrics([], created.initialBankroll),
    );
  }

  /** Edição parcial; a config é sempre renormalizada para o kind do agente. */
  async update(
    tenantId: string,
    id: string,
    input: UpdateAgentInput,
  ): Promise<AgentSummary> {
    const agent = await this.getRaw(tenantId, id);
    const kind = kindOf(agent.kind);

    if (input.status !== undefined && !AGENT_STATUSES.includes(input.status)) {
      throw new BadRequestException(`Status de agente inválido: ${input.status}`);
    }

    const data: Prisma.PredictionAgentUpdateInput = {};
    if (input.name !== undefined) data.name = sanitizeText(input.name, agent.name);
    if (input.status !== undefined) data.status = input.status;
    if (input.prompt !== undefined) data.prompt = sanitizeText(input.prompt, agent.prompt);
    if (input.config !== undefined) {
      data.config = toJson(
        normalizeConfig(kind, {
          ...configOf(kind, agent.config),
          ...input.config,
        }),
      );
    }

    const updated = await this.prisma.predictionAgent.update({ where: { id }, data });
    return this.summaryFor(updated);
  }

  /** Filho da evolução: herda kind e banca do pai, nasce na próxima geração. */
  async createChild(
    tenantId: string,
    parentId: string,
    input: { name: string; prompt: string; config: Partial<AgentConfig> },
  ): Promise<AgentSummary> {
    const parent = await this.getRaw(tenantId, parentId);
    const kind = kindOf(parent.kind);

    const created = await this.createAgentRow(tenantId, {
      name: sanitizeText(input.name, parent.name),
      kind,
      prompt: sanitizeText(input.prompt, parent.prompt),
      config: normalizeConfig(kind, {
        ...configOf(kind, parent.config),
        ...input.config,
      }),
      generation: parent.generation + 1,
      parentId: parent.id,
      initialBankroll: bankrollOf(parent.initialBankroll, AGENT_INITIAL_BANKROLL),
    });

    return this.buildSummary(
      created,
      computeLedger([], created.initialBankroll),
      computeRecentMetrics([], created.initialBankroll),
    );
  }

  // ---------------------------------------------------------------------------
  // Contabilidade (chamada pelo runner)
  // ---------------------------------------------------------------------------

  /**
   * Recalcula o cache do agente a partir das trades persistidas.
   * `lastRunAt` é responsabilidade do runner, não desta rotina.
   */
  async recompute(agentId: string): Promise<AgentSummary> {
    const agent = await this.prisma.predictionAgent.findUnique({ where: { id: agentId } });
    if (!agent) throw new NotFoundException(`Agente não encontrado: ${agentId}`);

    const trades = await this.prisma.predictionAgentTrade.findMany({
      where: { agentId },
      orderBy: { createdAt: 'desc' },
    });
    const ledger = computeLedger(trades, agent.initialBankroll);
    const brier = brierAccumulator(trades);

    const updated = await this.prisma.predictionAgent.update({
      where: { id: agentId },
      data: {
        cash: ledger.cash,
        equity: ledger.equity,
        peakEquity: Math.max(agent.peakEquity, ledger.equity),
        realizedPnl: ledger.realizedPnlUsd,
        tradesCount: ledger.tradesCount,
        settledCount: ledger.settled,
        wins: ledger.wins,
        losses: ledger.losses,
        brierSum: brier.sum,
        brierCount: brier.count,
      },
    });

    return this.buildSummary(
      updated,
      ledger,
      computeRecentMetrics(trades, agent.initialBankroll),
    );
  }

  /** Grava um snapshot do ledger, no máximo a cada 5 minutos por agente. */
  async maybeSnapshot(agentId: string): Promise<void> {
    const last = await this.prisma.predictionAgentSnapshot.findFirst({
      where: { agentId },
      orderBy: { createdAt: 'desc' },
    });
    if (last && Date.now() - last.createdAt.getTime() < SNAPSHOT_INTERVAL_MS) return;

    const agent = await this.prisma.predictionAgent.findUnique({ where: { id: agentId } });
    if (!agent) return;

    const trades = await this.prisma.predictionAgentTrade.findMany({
      where: { agentId },
      orderBy: { createdAt: 'desc' },
    });
    const ledger = computeLedger(trades, agent.initialBankroll);

    await this.prisma.predictionAgentSnapshot.create({
      data: {
        agentId,
        equity: ledger.equity,
        cash: ledger.cash,
        pnlUsd: ledger.realizedPnlUsd,
        drawdown: ledger.drawdownPct,
        brier: ledger.brier,
        trades: ledger.tradesCount,
      },
    });
  }

  /** Upsert da decisão do agente LLM por mercado (uma por slug). */
  async recordDecision(data: {
    agentId: string;
    tenantId: string;
    asset: string;
    window: string;
    marketSlug: string;
    action: string;
    confidence?: number;
    sizePct?: number;
    reason?: string;
    raw?: string;
    promptVersion?: number;
    tokensIn?: number;
    tokensOut?: number;
  }): Promise<void> {
    const payload = {
      tenantId: data.tenantId,
      asset: data.asset,
      window: data.window,
      action: data.action,
      confidence: data.confidence ?? null,
      sizePct: data.sizePct ?? null,
      reason: data.reason ?? null,
      raw: data.raw ?? null,
      promptVersion: data.promptVersion ?? 1,
      tokensIn: data.tokensIn ?? null,
      tokensOut: data.tokensOut ?? null,
    };

    await this.prisma.predictionAgentDecision.upsert({
      where: { agentId_marketSlug: { agentId: data.agentId, marketSlug: data.marketSlug } },
      create: { agentId: data.agentId, marketSlug: data.marketSlug, ...payload },
      update: payload,
    });
    await this.prisma.predictionAgent.update({
      where: { id: data.agentId },
      data: { lastDecisionAt: new Date() },
    });
  }

  // ---------------------------------------------------------------------------
  // Evolução e campeão
  // ---------------------------------------------------------------------------

  /** Última rodada de evolução do torneio (ou null quando nunca rodou). */
  async evolutionHistory(tenantId: string): Promise<EvolutionView | null> {
    const evolution = await this.prisma.predictionEvolution.findFirst({
      where: { tenantId },
      orderBy: { createdAt: 'desc' },
    });
    return evolutionView(evolution);
  }

  /** Maior geração existente no tenant (0 quando não há agentes). */
  async latestGeneration(tenantId: string): Promise<number> {
    const result = await this.prisma.predictionAgent.aggregate({
      where: { tenantId },
      _max: { generation: true },
    });
    return result._max.generation ?? 0;
  }

  /**
   * Melhor agente ativo por score. Prefere amostra ≥ 20 liquidadas (candidato
   * sério a dinheiro real); sem candidato, devolve o melhor ativo geral.
   */
  async champion(tenantId: string): Promise<AgentSummary | null> {
    await this.ensureSeeded(tenantId);
    return pickChampion(await this.loadSummaries(tenantId));
  }

  /**
   * Exporta a estratégia como perfil de agente em `/app/prompts`: cria o
   * perfil `lab-*` (primeira vez) ou atualiza o candidato vigente, com o
   * prompt + config + resultado simulado da estratégia. Nunca ativa sozinho.
   */
  async exportAsProfile(tenantId: string, id: string, targetProfileId?: string) {
    if (!this.prompts) throw new BadRequestException('Registro de prompts indisponível.');
    const summary = await this.summaryFor(await this.getRaw(tenantId, id));
    const slug = slugify(summary.name).slice(0, 40) || summary.kind;
    const profileId =
      targetProfileId?.trim() || `lab-${slug}-${tenantId.replace(/[^a-z0-9]/gi, '').slice(-6).toLowerCase()}`;
    const stats = [
      `tipo: ${summary.kind} · geração V${summary.generation}`,
      `pontuação: ${summary.score} · saldo: US$ ${summary.equity} · retorno: ${summary.roiPct}%`,
      `encerradas: ${summary.settled} · acertos: ${summary.winRatePct}% · calibração (Brier): ${summary.brier ?? '—'}`,
      `queda máxima: ${summary.drawdownPct}%`,
    ].join('\n');
    const systemPrompt = [
      summary.prompt.trim(),
      '',
      '---',
      `[Laboratório de estratégias — tese vencedora (SIMULADO, sem ordem real).`,
      `Agente "${summary.name}". Mérito medido, não promessa:`,
      `${stats}`,
      `Config: ${JSON.stringify(summary.config)}]`,
    ].join('\n');
    const notes =
      `Laboratório: ${summary.name} (score ${summary.score}, ROI ${summary.roiPct}%, ` +
      `${summary.settled} encerradas). Candidato — avalie e ative manualmente.`;
    const row = await this.prompts.upsertLabExport(profileId, systemPrompt, notes);
    return {
      profileId: row.profileId,
      promptId: row.id,
      version: row.version,
      status: row.status,
      agentId: summary.id,
      agentName: summary.name,
    };
  }

  /**
   * Exporta o ranking do laboratório (todas as estratégias + campeão).
   * CSV abre direto no Excel; JSON traz tese, config e critérios.
   */
  async exportRanking(tenantId: string, format: unknown) {
    const view = await this.overview(tenantId);
    const stamp = stampFilename();
    if (normalizeExportFormat(format) === 'json') {
      return {
        filename: `lab-estrategias-ranking-${stamp}.json`,
        mime: 'application/json; charset=utf-8',
        content: JSON.stringify(rankingExportJson(view), null, 2),
      };
    }
    return {
      filename: `lab-estrategias-ranking-${stamp}.csv`,
      mime: 'text/csv; charset=utf-8',
      content: rankingCsv(view.agents),
    };
  }

  /**
   * Exporta uma estratégia com os dados de análise.
   * CSV exige uma seção (`summary|trades|snapshots|decisions`); JSON aceita `all`.
   */
  async exportAgentData(tenantId: string, id: string, section: unknown, format: unknown) {
    const detail = await this.detail(tenantId, id);
    const part = normalizeExportSection(section);
    const stamp = stampFilename();
    const slug = slugify(detail.name).slice(0, 40) || 'estrategia';
    if (normalizeExportFormat(format) === 'json') {
      return {
        filename: `lab-estrategia-${slug}-${part}-${stamp}.json`,
        mime: 'application/json; charset=utf-8',
        content: JSON.stringify(agentExportJson(detail, part), null, 2),
      };
    }
    if (!isCsvSection(part)) {
      throw new BadRequestException(
        'Para CSV escolha uma seção: summary, trades, snapshots ou decisions (ou use JSON para tudo).',
      );
    }
    const content =
      part === 'trades'
        ? tradesCsv(detail.tradeHistory)
        : part === 'snapshots'
          ? snapshotsCsv(detail.snapshots)
          : part === 'decisions'
            ? decisionsCsv(detail.decisions)
            : agentSummaryCsv(detail);
    return {
      filename: `lab-estrategia-${slug}-${part}-${stamp}.csv`,
      mime: 'text/csv; charset=utf-8',
      content,
    };
  }

  // ---------------------------------------------------------------------------
  // Internos
  // ---------------------------------------------------------------------------

  private async loadSummaries(tenantId: string): Promise<AgentSummary[]> {
    const agents = await this.prisma.predictionAgent.findMany({
      where: { tenantId },
      orderBy: [{ generation: 'asc' }, { createdAt: 'asc' }],
    });
    if (!agents.length) return [];

    const trades = await this.prisma.predictionAgentTrade.findMany({
      where: { tenantId },
      orderBy: { createdAt: 'desc' },
    });
    const byAgent = new Map<string, PredictionAgentTrade[]>();
    for (const trade of trades) {
      const bucket = byAgent.get(trade.agentId) ?? [];
      bucket.push(trade);
      byAgent.set(trade.agentId, bucket);
    }

    return agents.map((agent) => {
      const agentTrades = byAgent.get(agent.id) ?? [];
      return this.buildSummary(
        agent,
        computeLedger(agentTrades, agent.initialBankroll),
        computeRecentMetrics(agentTrades, agent.initialBankroll),
      );
    });
  }

  private async summaryFor(agent: PredictionAgent): Promise<AgentSummary> {
    const trades = await this.prisma.predictionAgentTrade.findMany({
      where: { agentId: agent.id },
      orderBy: { createdAt: 'desc' },
    });
    return this.buildSummary(
      agent,
      computeLedger(trades, agent.initialBankroll),
      computeRecentMetrics(trades, agent.initialBankroll),
    );
  }

  private buildSummary(
    agent: PredictionAgent,
    ledger: LedgerResult,
    recent: RecentMetrics,
  ): AgentSummary {
    const kind = kindOf(agent.kind);
    const initialBankroll = finite(agent.initialBankroll, AGENT_INITIAL_BANKROLL);
    const roiPct =
      initialBankroll > 0
        ? round(((ledger.equity - initialBankroll) / initialBankroll) * 100, 2)
        : 0;

    const readiness = buildReadiness({
      settled: ledger.settled,
      roiPct,
      brier: ledger.brier,
      drawdownPct: ledger.drawdownPct,
      winRatePct: ledger.winRatePct,
      recent,
    });
    const fitness = fitnessScore({
      recent,
      lifetimeRoiPct: roiPct,
      lifetimeBrier: ledger.brier,
    });

    return {
      id: agent.id,
      tenantId: agent.tenantId,
      name: agent.name,
      kind,
      status: statusOf(agent.status),
      generation: agent.generation,
      parentId: agent.parentId,
      prompt: agent.prompt,
      config: configOf(kind, agent.config),
      initialBankroll,
      cash: ledger.cash,
      equity: ledger.equity,
      openCostUsd: ledger.openCostUsd,
      pnlUsd: ledger.realizedPnlUsd,
      roiPct,
      trades: ledger.tradesCount,
      settled: ledger.settled,
      wins: ledger.wins,
      losses: ledger.losses,
      winRatePct: ledger.winRatePct,
      brier: ledger.brier,
      drawdownPct: ledger.drawdownPct,
      score: fitness,
      fitnessScore: fitness,
      recent,
      readiness,
      lastRunAt: iso(agent.lastRunAt),
      lastDecisionAt: iso(agent.lastDecisionAt),
      createdAt: agent.createdAt.toISOString(),
      updatedAt: agent.updatedAt.toISOString(),
    };
  }

  /** Cria a linha do agente e o snapshot inicial (equity = banca). */
  private async createAgentRow(
    tenantId: string,
    data: NewAgentData,
  ): Promise<PredictionAgent> {
    const agent = await this.prisma.predictionAgent.create({
      data: {
        tenantId,
        name: data.name,
        kind: data.kind,
        status: 'ACTIVE',
        prompt: data.prompt,
        config: toJson(data.config),
        generation: data.generation,
        parentId: data.parentId,
        initialBankroll: data.initialBankroll,
        cash: data.initialBankroll,
        equity: data.initialBankroll,
        peakEquity: data.initialBankroll,
        realizedPnl: 0,
        tradesCount: 0,
        settledCount: 0,
        wins: 0,
        losses: 0,
        brierSum: 0,
        brierCount: 0,
      },
    });

    await this.prisma.predictionAgentSnapshot.create({
      data: {
        agentId: agent.id,
        equity: data.initialBankroll,
        cash: data.initialBankroll,
        pnlUsd: 0,
        drawdown: 0,
        brier: null,
        trades: 0,
      },
    });

    return agent;
  }
}

// -----------------------------------------------------------------------------
// Helpers puros
// -----------------------------------------------------------------------------

function pickChampion(agents: AgentSummary[]): AgentSummary | null {
  const active = agents.filter((agent) => agent.status === 'ACTIVE');
  if (!active.length) return null;
  // Melhor score entre os que já têm a amostra recente do gate promissor.
  // Se nenhum chegou lá, cai no melhor score ativo (o checklist mostra a amostra).
  const qualified = active.filter(
    (agent) => (agent.recent?.settled ?? agent.settled) >= 15,
  );
  const pool = qualified.length ? qualified : active;
  return pool.reduce((best, agent) => (agent.score > best.score ? agent : best));
}

function kindOf(value: string): AgentKind {
  return value === 'llm' ? 'llm' : 'quant';
}

function statusOf(value: string): AgentStatus {
  return value === 'PAUSED' || value === 'RETIRED' ? value : 'ACTIVE';
}

/** Config tolerante a registros antigos/incompletos: renormaliza o kind. */
function configOf(kind: AgentKind, raw: unknown): AgentConfig {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return normalizeConfig(kind);
  }
  const partial = { ...(raw as Partial<AgentConfig>) };
  if (!Array.isArray(partial.assets)) delete partial.assets;
  if (!Array.isArray(partial.windows)) delete partial.windows;
  return normalizeConfig(kind, partial);
}

/** Soma/contagem de Brier com o mesmo filtro do computeLedger. */
function brierAccumulator(trades: PredictionAgentTrade[]): { sum: number; count: number } {
  let sum = 0;
  let count = 0;
  for (const trade of trades) {
    const side = String(trade.side || '').toUpperCase();
    if (side !== 'SELL' && side !== 'SETTLE') continue;
    const fair = trade.fairPAtEntry;
    if (fair == null || !Number.isFinite(fair) || fair < 0 || trade.resolvedUp == null) continue;
    const outcomeUp = String(trade.outcome).toUpperCase() === 'UP';
    const observed = Boolean(trade.resolvedUp) === outcomeUp ? 1 : 0;
    sum += (fair - observed) ** 2;
    count += 1;
  }
  return { sum: round(sum, 6), count };
}

function openPositionsView(
  positions: LedgerResult['openPositions'],
  trades: PredictionAgentTrade[],
): AgentOpenPosition[] {
  const meta = new Map<string, { asset: string; window: string }>();
  for (const trade of trades) {
    if (meta.has(trade.marketSlug)) continue;
    meta.set(trade.marketSlug, { asset: trade.asset, window: trade.window });
  }

  return positions.map((position) => {
    const found = meta.get(position.marketSlug);
    return {
      ...position,
      asset: found?.asset ?? assetFromSlug(position.marketSlug),
      window: found?.window ?? windowFromSlug(position.marketSlug),
    };
  });
}

function assetFromSlug(slug: string): string {
  const match = /(btc|eth|sol|xrp)/i.exec(slug);
  return match ? match[1].toUpperCase() : '';
}

function windowFromSlug(slug: string): string {
  if (/(^|-)15m(-|$)/i.test(slug)) return '15m';
  if (/(^|-)5m(-|$)/i.test(slug)) return '5m';
  return '';
}

function tradeView(trade: PredictionAgentTrade): AgentTradeView {
  return {
    id: trade.id,
    asset: trade.asset,
    window: trade.window,
    marketSlug: trade.marketSlug,
    outcome: trade.outcome,
    side: trade.side,
    shares: trade.shares,
    price: trade.price,
    costUsd: trade.costUsd,
    proceedsUsd: trade.proceedsUsd,
    pnlUsd: trade.pnlUsd,
    fairPAtEntry: trade.fairPAtEntry,
    model: trade.model,
    resolvedUp: trade.resolvedUp,
    settledAt: iso(trade.settledAt),
    createdAt: trade.createdAt.toISOString(),
  };
}

function snapshotView(snapshot: PredictionAgentSnapshot): AgentSnapshotView {
  return {
    id: snapshot.id,
    equity: snapshot.equity,
    cash: snapshot.cash,
    pnlUsd: snapshot.pnlUsd,
    drawdown: snapshot.drawdown,
    brier: snapshot.brier,
    trades: snapshot.trades,
    createdAt: snapshot.createdAt.toISOString(),
  };
}

function decisionView(decision: PredictionAgentDecision): AgentDecisionView {
  return {
    id: decision.id,
    asset: decision.asset,
    window: decision.window,
    marketSlug: decision.marketSlug,
    action: decision.action,
    confidence: decision.confidence,
    sizePct: decision.sizePct,
    reason: decision.reason,
    raw: decision.raw,
    promptVersion: decision.promptVersion,
    tokensIn: decision.tokensIn,
    tokensOut: decision.tokensOut,
    createdAt: decision.createdAt.toISOString(),
  };
}

function evolutionView(evolution: PredictionEvolution | null): EvolutionView | null {
  if (!evolution) return null;
  return {
    id: evolution.id,
    generation: evolution.generation,
    kind: evolution.kind,
    summary: evolution.summary,
    createdAt: evolution.createdAt.toISOString(),
  };
}

function sanitizeText(value: string | undefined, fallback: string): string {
  if (value === undefined) return fallback;
  const trimmed = value.trim();
  return trimmed.length ? trimmed : fallback;
}

/** Slug estável para o perfil `lab-*` (reexportar atualiza o mesmo perfil). */
function slugify(value: string): string {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function bankrollOf(value: number | undefined, fallback: number): number {
  const bankroll = Number(value);
  if (!Number.isFinite(bankroll) || bankroll <= 0) return fallback;
  return round(bankroll, 2);
}

function toJson(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

function iso(value: Date | null): string | null {
  return value ? value.toISOString() : null;
}
function finite(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}

function round(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}
