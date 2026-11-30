import { Injectable, Logger } from '@nestjs/common';
import { PredictionAgent, PredictionAgentTrade } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AgentLlmService } from './agent-llm.service';
import { computeLedger, LedgerResult } from './agent.ledger';
import { normalizeConfig } from './agent.config';
import {
  AGENT_ASSETS,
  AGENT_WINDOWS,
  AgentAsset,
  AgentConfig,
  AgentKind,
  AgentWindow,
  AgentDecisionResult,
} from './agent.types';
import {
  AgentTradeRow,
  EntryCandidate,
  MAX_TRACKED_SLUGS,
  elapsedSeconds,
  planSettlement,
  priceInBand,
  quantEntry,
  resolveBuyFill,
  shrinkMarket,
  sizeEntry,
  toInventoryTrades,
  winnerOf,
} from './agent-strategy';
import { AgentsService } from './agents.service';
import { MarketRow, PolymarketService } from './polymarket.service';
import { computeInventory } from './strategy';

/**
 * Runner do torneio de agentes PAPER.
 *
 * Uma rodada monta o snapshot de mercado uma única vez (o cache do
 * PolymarketService deduplica as séries), liquida os slugs vencidos de cada
 * agente e avalia novas entradas. Nada aqui envia ordem real: compras usam o
 * livro da CLOB apenas para simular o preço médio.
 */

const AGENT_CONCURRENCY = 3;
const WARN_CHARS = 120;

export interface AgentRunOptions {
  asset?: string;
  window?: string;
  agentId?: string;
}

export interface AgentRunSummary {
  ran: number;
  trades: number;
  settled: number;
  skipped: number;
  errors: string[];
  /** Motivo -> quantidade, para a UI explicar por que não houve trade. */
  skipReasons: Record<string, number>;
}

interface PriceSnapshot {
  up: number | null;
  down: number | null;
  fairUp: number | null;
  spot: number | null;
  strike: number | null;
}

interface MarketMeta extends PriceSnapshot {
  asset: string;
  window: string;
  endAtMs: number;
  settled: boolean;
}

interface AgentRunCounters {
  trades: number;
  settled: number;
  skipped: number;
  errors: string[];
  skipReasons: Record<string, number>;
}

const finite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

const pairKey = (asset: string, window: string): string => `${asset}:${window}`;

const splitPair = (key: string): [string, string] => {
  const index = key.lastIndexOf(':');
  return index >= 0 ? [key.slice(0, index), key.slice(index + 1)] : [key, ''];
};

const keyOf = (slug: string, outcome: string): string =>
  `${slug}:${String(outcome).toUpperCase()}`;

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error ?? 'erro');

@Injectable()
export class AgentRunnerService {
  private readonly logger = new Logger(AgentRunnerService.name);
  /** Slugs recentes: permite liquidar mercados que já saíram do feed. */
  private readonly marketMeta = new Map<string, MarketMeta>();
  /**
   * Rodada em andamento por tenant. Um clique manual durante o cron "entra"
   * na mesma promise em vez de retornar erro — o usuário vê o resultado do
   * ciclo que já estava rodando, sem duplicar trades.
   */
  private readonly running = new Map<string, Promise<AgentRunSummary>>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly polymarket: PolymarketService,
    private readonly agents: AgentsService,
    private readonly agentLlm: AgentLlmService,
  ) {}

  // ---------------------------------------------------------------------------
  // Rodada manual / por tenant
  // ---------------------------------------------------------------------------

  /**
   * Executa uma rodada completa do torneio do tenant.
   *
   * `agentId` roda só o agente pedido (precisa estar ACTIVE); `asset`/`window`
   * restringem os mercados avaliados. Erros de um agente não interrompem os
   * demais — são coletados em `errors`.
   */
  async run(tenantId: string, options: AgentRunOptions = {}): Promise<AgentRunSummary> {
    const current = this.running.get(tenantId);
    if (current) return current;

    const task = this.executeRun(tenantId, options).finally(() => {
      this.running.delete(tenantId);
    });
    this.running.set(tenantId, task);
    return task;
  }

  private async executeRun(
    tenantId: string,
    options: AgentRunOptions,
  ): Promise<AgentRunSummary> {
    const summary: AgentRunSummary = {
      ran: 0,
      trades: 0,
      settled: 0,
      skipped: 0,
      errors: [],
      skipReasons: {},
    };

    try {
      let agents = await this.loadAgents(tenantId);

      if (options.agentId) {
        agents = agents.filter((agent) => agent.id === options.agentId);
        if (!agents.length) {
          summary.errors.push(`agente não encontrado ou inativo: ${options.agentId}`);
          return summary;
        }
      }

      const pairs = this.collectPairs(agents, options, summary.errors);
      if (!pairs.length) return summary;

      // Mesmo com o feed vazio (falha de rede), os agentes rodam para liquidar
      // posições vencidas a partir do mapa de slugs em memória.
      const marketMap = await this.loadMarkets(pairs, summary.errors);

      for (let index = 0; index < agents.length; index += AGENT_CONCURRENCY) {
        const batch = agents.slice(index, index + AGENT_CONCURRENCY);
        const results = await Promise.allSettled(
          batch.map((agent) => this.runAgent(agent, marketMap)),
        );

        results.forEach((result, position) => {
          const agent = batch[position];
          if (result.status === 'fulfilled') {
            summary.ran += 1;
            summary.trades += result.value.trades;
            summary.settled += result.value.settled;
            summary.skipped += result.value.skipped;
            summary.errors.push(...result.value.errors);
            for (const [reason, count] of Object.entries(result.value.skipReasons ?? {})) {
              summary.skipReasons[reason] = (summary.skipReasons[reason] ?? 0) + count;
            }
            return;
          }
          summary.errors.push(`${agent.name}: ${messageOf(result.reason)}`);
        });
      }
    } catch (error) {
      summary.errors.push(messageOf(error));
    }

    return summary;
  }

  /**
   * Cron: roda o torneio dos tenants com agentes ACTIVE e carteira.
   *
   * O filtro por carteira evita que um tenant "fantasma" (sem portfólio, mas
   * com agentes criados por engano) consuma LLM/CLOB em segundo plano. Se não
   * houver nenhum agente ainda, usa as carteiras para o seed implícito.
   *
   * Este método é mantido para testes/uso manual; o cron automático agora é
   * `AgentTournamentService.autoTick`, que respeita a sessão de busca.
   */
  async autoRunAll(): Promise<void> {
    if (process.env.ENABLE_CRON === 'false') return;
    if (process.env.PREDICTION_AGENTS_AUTO === 'false') return;

    try {
      const groups = await this.prisma.predictionAgent.groupBy({
        by: ['tenantId'],
        where: { status: 'ACTIVE' },
      });
      let tenantIds = groups.map((group) => group.tenantId);

      if (tenantIds.length) {
        const withPortfolio = await this.prisma.tenant.findMany({
          where: { id: { in: tenantIds }, portfolios: { some: {} } },
          select: { id: true },
        });
        tenantIds = withPortfolio.map((tenant) => tenant.id);
      }

      if (!tenantIds.length) {
        const tenants = await this.prisma.tenant.findMany({
          where: { portfolios: { some: {} } },
          select: { id: true },
        });
        tenantIds = tenants.map((tenant) => tenant.id);
      }

      for (const tenantId of tenantIds) {
        const result = await this.run(tenantId);
        if (result.errors.length) {
          this.logger.warn(
            `torneio ${tenantId}: ${result.errors[0].slice(0, WARN_CHARS)}`,
          );
        }
      }
    } catch (error) {
      this.logger.warn(`torneio auto-run: ${messageOf(error).slice(0, WARN_CHARS)}`);
    }
  }

  // ---------------------------------------------------------------------------
  // Carga de agentes e mercados (uma vez por rodada)
  // ---------------------------------------------------------------------------

  private async loadAgents(tenantId: string): Promise<PredictionAgent[]> {
    let agents = await this.agents.activeAgents(tenantId);
    if (!agents.length) {
      await this.agents.ensureSeeded(tenantId);
      agents = await this.agents.activeAgents(tenantId);
    }
    return agents;
  }

  /**
   * Pares asset/window acompanhados pelos agentes da rodada, respeitando os
   * filtros manuais. Cada par é consultado uma única vez, nunca por agente.
   */
  private collectPairs(
    agents: PredictionAgent[],
    options: AgentRunOptions,
    errors: string[],
  ): string[] {
    const assetFilter = options.asset ? String(options.asset).trim().toUpperCase() : null;
    const windowFilter = options.window ? String(options.window).trim().toLowerCase() : null;

    if (assetFilter && !AGENT_ASSETS.includes(assetFilter as AgentAsset)) {
      errors.push(`asset inválido: ${options.asset}`);
      return [];
    }
    if (windowFilter && !AGENT_WINDOWS.includes(windowFilter as AgentWindow)) {
      errors.push(`window inválida: ${options.window}`);
      return [];
    }

    const pairs = new Set<string>();
    for (const agent of agents) {
      const config = normalizeConfig(
        agent.kind as AgentKind,
        (agent.config ?? {}) as unknown as Partial<AgentConfig>,
      );
      for (const asset of config.assets) {
        if (assetFilter && asset !== assetFilter) continue;
        for (const window of config.windows) {
          if (windowFilter && window !== windowFilter) continue;
          pairs.add(pairKey(asset, window));
        }
      }
    }
    return [...pairs];
  }

  /**
   * Snapshot único de mercado. O `upDownMarkets` sem filtro monta todas as
   * séries de uma vez; distribuir as linhas por par evita N leituras iguais.
   */
  private async loadMarkets(
    pairs: string[],
    errors: string[],
  ): Promise<Map<string, MarketRow[]>> {
    const wanted = new Set(pairs);
    const marketMap = new Map<string, MarketRow[]>();

    try {
      const rows = (await this.polymarket.upDownMarkets()) || [];
      for (const row of rows) {
        if (!row?.slug) continue;
        const key = pairKey(row.asset, row.window);
        this.rememberMarket(row);
        if (!wanted.has(key)) continue;
        const bucket = marketMap.get(key) ?? [];
        bucket.push(row);
        marketMap.set(key, bucket);
      }
    } catch (error) {
      errors.push(`mercados: ${messageOf(error)}`);
    }

    return marketMap;
  }

  /** Guarda preço/spot/strike recentes por slug para o settlement retroativo. */
  private rememberMarket(market: MarketRow): void {
    const previous = this.marketMeta.get(market.slug);
    const now = Date.now();
    this.marketMeta.set(market.slug, {
      asset: market.asset,
      window: market.window,
      endAtMs: now + Math.max(0, Number(market.secondsLeft) || 0) * 1000,
      up: finite(market.up?.price) ? market.up.price : (previous?.up ?? null),
      down: finite(market.down?.price) ? market.down.price : (previous?.down ?? null),
      fairUp: finite(market.up?.fairP) ? market.up.fairP : (previous?.fairUp ?? null),
      spot: finite(market.spot) ? (market.spot as number) : (previous?.spot ?? null),
      strike: finite(market.strike) ? (market.strike as number) : (previous?.strike ?? null),
      settled: previous?.settled ?? false,
    });

    if (this.marketMeta.size > MAX_TRACKED_SLUGS) {
      const overflow = [...this.marketMeta.entries()]
        .sort((a, b) => a[1].endAtMs - b[1].endAtMs)
        .slice(0, this.marketMeta.size - MAX_TRACKED_SLUGS);
      for (const [slug] of overflow) this.marketMeta.delete(slug);
    }
  }

  // ---------------------------------------------------------------------------
  // Rodada de um agente
  // ---------------------------------------------------------------------------

  private async runAgent(
    agent: PredictionAgent,
    marketMap: Map<string, MarketRow[]>,
  ): Promise<AgentRunCounters> {
    const config = normalizeConfig(
      agent.kind as AgentKind,
      (agent.config ?? {}) as unknown as Partial<AgentConfig>,
    );
    const counters: AgentRunCounters = {
      trades: 0,
      settled: 0,
      skipped: 0,
      errors: [],
      skipReasons: {},
    };

    try {
      let trades = await this.prisma.predictionAgentTrade.findMany({
        where: { agentId: agent.id },
        orderBy: { createdAt: 'asc' },
      });
      let ledger = computeLedger(trades, agent.initialBankroll);

      // 1) Settlement antes de decidir: o caixa da rodada já nasce atualizado.
      const settlement = await this.settleAgent(agent, trades, ledger, marketMap);
      trades = settlement.trades;
      ledger = settlement.ledger;
      counters.settled += settlement.settled;
      counters.errors.push(...settlement.errors);

      const decidedSlugs =
        agent.kind === 'llm' ? await this.loadDecisionSlugs(agent.id) : new Set<string>();

      // 2) Entradas: no máximo uma por slug/rodada, respeitando a janela.
      for (const [pair, rows] of marketMap) {
        const [asset, window] = splitPair(pair);
        if (!config.assets.includes(asset as AgentAsset)) continue;
        if (!config.windows.includes(window as AgentWindow)) continue;

        const market = rows.find((row) => row.secondsLeft > 0);
        if (!market) {
          this.skip(counters, 'sem_mercado');
          continue;
        }

        if (elapsedSeconds(market) < config.minElapsedSec) {
          this.skip(counters, 'janela_nova');
          continue;
        }

        const slugTrades = trades.filter((trade) => trade.marketSlug === market.slug);
        if (slugTrades.some((trade) => String(trade.side).toUpperCase() === 'SETTLE')) {
          this.skip(counters, 'liquidado');
          continue;
        }

        const buys = slugTrades.filter(
          (trade) => String(trade.side).toUpperCase() === 'BUY',
        ).length;
        if (buys >= config.maxTradesPerWindow) {
          this.skip(counters, 'posicionado');
          continue;
        }

        if (agent.kind === 'llm' && decidedSlugs.has(market.slug)) {
          this.skip(counters, 'llm_decidiu');
          continue;
        }

        try {
          const decisionMarket = shrinkMarket(market, config.probShrink);
          const candidate =
            agent.kind === 'llm'
              ? await this.llmCandidate(agent, decisionMarket, ledger, config, decidedSlugs)
              : quantEntry(decisionMarket, computeInventory(toInventoryTrades(slugTrades)), config);
          if (!candidate) {
            this.skip(counters, agent.kind === 'llm' ? 'llm_hold' : 'sem_edge');
            continue;
          }

          const side = candidate.outcome === 'UP' ? decisionMarket.up : decisionMarket.down;
          const price = side.price;

          // O modelo acerta a faixa 0,02–0,05; edges extremos são overconfident.
          // O contrário é excluído do teto porque a tese dele é o edge negativo.
          // Os gates de edge são do modelo quant. O LLM decide pelo prompt e o
          // contrário compra justamente o lado com edge negativo.
          if (candidate.source === 'quant' && finite(price)) {
            const netEdge = side.fairP - price - config.feeBuffer;
            const sidePenalty =
              candidate.outcome === 'UP' ? config.upEdgePenalty : config.downEdgePenalty;
            if (netEdge < config.edgeThreshold + sidePenalty) {
              this.skip(counters, 'edge_lado');
              continue;
            }
            if (netEdge > config.maxEdge) {
              this.skip(counters, 'edge_alto');
              continue;
            }
          }

          if (!priceInBand(price, config)) {
            this.skip(counters, 'fora_da_faixa');
            continue;
          }

          const shares = sizeEntry({
            price: price as number,
            cash: ledger.cash,
            equity: ledger.equity,
            config,
            desiredShares: candidate.shares,
          });
          if (!shares) {
            this.skip(counters, 'sem_tamanho');
            continue;
          }

          const book = await this.safeBook(side.tokenId);
          const fill = resolveBuyFill(book, price, shares);
          if (!fill) {
            this.skip(counters, 'sem_livro');
            continue;
          }

          const created = await this.prisma.predictionAgentTrade.create({
            data: {
              agentId: agent.id,
              tenantId: agent.tenantId,
              asset: market.asset,
              window: market.window,
              marketSlug: market.slug,
              outcome: candidate.outcome,
              side: 'BUY',
              shares,
              price: fill.price,
              costUsd: fill.costUsd,
              fairPAtEntry: finite(side.fairP) ? side.fairP : null,
              model: market.model ?? null,
              pricePaid: fill.price,
            },
          });

          trades.push(created);
          // Caixa/openCost/posições já refletem a compra antes do próximo par.
          ledger = computeLedger(trades, agent.initialBankroll);
          counters.trades += 1;
        } catch (error) {
          counters.errors.push(
            `${market.asset}/${market.window} ${market.slug}: ${messageOf(error)}`,
          );
        }
      }
    } catch (error) {
      counters.errors.push(`${agent.name}: ${messageOf(error)}`);
    } finally {
      try {
        await this.agents.recompute(agent.id);
        await this.agents.maybeSnapshot(agent.id);
        await this.prisma.predictionAgent.update({
          where: { id: agent.id },
          data: { lastRunAt: new Date() },
        });
      } catch (error) {
        counters.errors.push(`${agent.name} (recompute): ${messageOf(error)}`);
      }
    }

    return counters;
  }

  private skip(counters: AgentRunCounters, reason: string): void {
    counters.skipped += 1;
    counters.skipReasons[reason] = (counters.skipReasons[reason] ?? 0) + 1;
  }

  private async loadDecisionSlugs(agentId: string): Promise<Set<string>> {
    const decisions = await this.prisma.predictionAgentDecision.findMany({
      where: { agentId },
      select: { marketSlug: true },
    });
    return new Set(decisions.map((decision) => decision.marketSlug));
  }

  /**
   * Consulta o LLM e registra a decisão (inclusive HOLD) antes de aplicar os
   * gates locais de confiança e faixa de preço.
   */
  private async llmCandidate(
    agent: PredictionAgent,
    market: MarketRow,
    ledger: LedgerResult,
    config: AgentConfig,
    decidedSlugs: Set<string>,
  ): Promise<EntryCandidate | null> {
    const decision: AgentDecisionResult = await this.agentLlm.decide(agent, market, {
      cash: ledger.cash,
      equity: ledger.equity,
      openPositions: ledger.openPositions.map((position) => ({
        outcome: position.outcome,
        shares: position.shares,
        avgPrice: position.avgPrice,
      })),
    });

    await this.agents.recordDecision({
      agentId: agent.id,
      tenantId: agent.tenantId,
      asset: market.asset,
      window: market.window,
      marketSlug: market.slug,
      action: decision.action,
      confidence: decision.confidence,
      sizePct: decision.sizePct,
      reason: decision.reason,
      raw: decision.raw,
      promptVersion: decision.promptVersion,
      tokensIn: decision.tokensIn,
      tokensOut: decision.tokensOut,
    });
    decidedSlugs.add(market.slug);

    if (decision.action !== 'BUY_UP' && decision.action !== 'BUY_DOWN') return null;
    if (!(decision.confidence >= config.minConfidence)) return null;

    const sizePct = Math.min(1, Math.max(0, Number(decision.sizePct) || 0));
    const shares = Math.floor(config.maxShares * sizePct);
    if (shares <= 0) return null;

    return {
      outcome: decision.action === 'BUY_UP' ? 'UP' : 'DOWN',
      shares,
      source: 'llm',
    };
  }

  // ---------------------------------------------------------------------------
  // Settlement
  // ---------------------------------------------------------------------------

  /**
   * Liquida as posições abertas de slugs vencidos.
   *
   * Candidatos vêm de duas fontes: linhas já vencidas do feed (secondsLeft 0) e
   * slugs que saíram da listagem, recuperados do mapa em memória. O vencedor
   * usa a mesma ordem do desk (spot x strike, depois preço, depois fairP).
   */
  private async settleAgent(
    agent: PredictionAgent,
    trades: PredictionAgentTrade[],
    ledger: LedgerResult,
    marketMap: Map<string, MarketRow[]>,
  ): Promise<{
    trades: PredictionAgentTrade[];
    ledger: LedgerResult;
    settled: number;
    errors: string[];
  }> {
    const now = new Date();
    const nowMs = now.getTime();
    const openSlugs = new Set(ledger.openPositions.map((position) => position.marketSlug));
    const errors: string[] = [];

    if (!openSlugs.size) return { trades, ledger, settled: 0, errors };

    const settledKeys = new Set(
      trades
        .filter((trade) => String(trade.side).toUpperCase() === 'SETTLE')
        .map((trade) => keyOf(trade.marketSlug, trade.outcome)),
    );
    const candidates = new Map<string, PriceSnapshot>();

    for (const rows of marketMap.values()) {
      for (const row of rows) {
        if (!row?.slug || row.secondsLeft > 0 || !openSlugs.has(row.slug)) continue;
        candidates.set(row.slug, {
          up: row.up.price,
          down: row.down.price,
          fairUp: finite(row.up.fairP) ? row.up.fairP : null,
          spot: finite(row.spot) ? (row.spot as number) : null,
          strike: finite(row.strike) ? (row.strike as number) : null,
        });
      }
    }

    for (const slug of openSlugs) {
      if (candidates.has(slug)) continue;
      const meta = this.marketMeta.get(slug);
      if (!meta || meta.endAtMs > nowMs) continue;
      candidates.set(slug, {
        up: meta.up,
        down: meta.down,
        fairUp: meta.fairUp,
        spot: meta.spot,
        strike: meta.strike,
      });
    }

    let updated = trades;
    let created = 0;

    for (const [slug, prices] of candidates) {
      const winner = winnerOf(
        prices.up,
        prices.down,
        prices.fairUp,
        prices.spot,
        prices.strike,
      );
      if (!winner) continue;

      try {
        const slugTrades = updated.filter((trade) => trade.marketSlug === slug);
        if (!slugTrades.length) continue;
        const plans = planSettlement(slugTrades as AgentTradeRow[], winner, now);

        for (const plan of plans) {
          const settledKey = keyOf(slug, plan.outcome);
          if (settledKeys.has(settledKey)) continue;

          const trade = await this.prisma.predictionAgentTrade.create({
            data: {
              agentId: agent.id,
              tenantId: agent.tenantId,
              asset: plan.asset,
              window: plan.window,
              marketSlug: slug,
              outcome: plan.outcome,
              side: 'SETTLE',
              shares: plan.shares,
              price: plan.price,
              costUsd: plan.costUsd,
              proceedsUsd: plan.proceedsUsd,
              pnlUsd: plan.pnlUsd,
              holdSeconds: plan.holdSeconds,
              fairPAtEntry: plan.fairPAtEntry,
              resolvedUp: winner === 'UP',
              settledAt: now,
            },
          });

          updated = [...updated, trade];
          settledKeys.add(settledKey);
          created += 1;
        }
      } catch (error) {
        errors.push(`settlement ${slug}: ${messageOf(error)}`);
      }

      const meta = this.marketMeta.get(slug);
      if (meta) meta.settled = true;
    }

    return {
      trades: updated,
      // Recalcula antes das compras da rodada; a fonte final segue o recompute.
      ledger: created ? computeLedger(updated, agent.initialBankroll) : ledger,
      settled: created,
      errors,
    };
  }

  private async safeBook(tokenId: string) {
    if (!tokenId) return null;
    try {
      return await this.polymarket.book(tokenId);
    } catch (error) {
      this.logger.debug(`livro indisponível (${tokenId}): ${messageOf(error)}`);
      return null;
    }
  }
}
