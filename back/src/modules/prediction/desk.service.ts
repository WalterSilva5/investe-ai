import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PredictionTrade } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { BookLevel, fillAtSize } from './book';
import { MarketRow, PolymarketService } from './polymarket.service';
import {
  DEFAULT_STRATEGY_CONFIG,
  InventoryTrade,
  Outcome,
  StrategyAction,
  StrategyConfig,
  StrategyDecision,
  StrategyInventory,
  averageEntryMs,
  computeInventory,
  decideActions,
  payoffAtResolution,
  settlementPositions,
} from './strategy';

type Asset = 'BTC' | 'ETH' | 'SOL' | 'XRP';
type Window = '5m' | '15m';
type FillSource = 'book' | 'indicative';

const ASSETS: Asset[] = ['BTC', 'ETH', 'SOL', 'XRP'];
const WINDOWS: Window[] = ['5m', '15m'];
const CYCLE_MS = 5_000;
const FEED_SIZE = 50;
const INDICATIVE_SPREAD = 0.01;
/** Amostra do book walk mostrada no desk (não é ordem real). */
const CURVE_SAMPLE_STEPS = 5;

const NOTE =
  'PAPER: simulação com preços reais; nenhuma ordem é enviada à Polymarket. ' +
  'A posição principal é mantida até o settlement. O vencedor compara spot x strike quando ' +
  'disponível; sem strike, usa o último preço do outcome como aproximação.';

export interface FeedEvent {
  at: string;
  kind: string;
  text: string;
}

interface MarketMeta {
  asset: string;
  window: string;
  endAtMs: number;
  lastUpPrice: number | null;
  lastDownPrice: number | null;
  lastFairUp: number | null;
  lastSpot: number | null;
  lastStrike: number | null;
  settled: boolean;
}

interface DeskState {
  lastCycleAt: number;
  lastDecision: StrategyDecision | null;
  market: MarketRow | null;
  marketAt: number;
  lastFetchFailed: boolean;
  feed: FeedEvent[];
  meta: Map<string, MarketMeta>;
}

export interface Fill {
  price: number;
  costUsd: number;
  impactPct: number;
  source: FillSource;
}

export interface WalletStats {
  pnlAllTime: number;
  avgTrade: number;
  medianTrade: number;
  tradesPerHour: number;
  winRatePct: number;
  avgHoldSeconds: number;
  active: boolean;
}

export interface AskCurve {
  outcome: 'UP';
  levels: Array<{ price: number; size: number }>;
  buckets: { early: number; mid: number; late: number };
  betterFill: { shares: number; avgPrice: number; impactPct: number } | null;
}

export interface PhasePoint {
  asset: Asset;
  x: number;
  y: number;
  size: number;
}

export interface DeskConfigView {
  edgeThreshold: number;
  feeBuffer: number;
  maxShares: number;
  sizeStep: number;
  hedgeRatio: number;
}

export interface DeskSnapshot {
  asset: Asset;
  window: Window;
  asOf: string;
  strategy: { name: string; mode: 'PAPER'; auto: boolean };
  config: DeskConfigView;
  market: MarketRow | null;
  feed: FeedEvent[];
  wallet: WalletStats;
  inventory: StrategyInventory;
  payoff: { ifUpUsd: number; ifDownUsd: number };
  opportunities: Array<{ label: string; value: string }>;
  askCurve: AskCurve | null;
  phase: { points: PhasePoint[]; netDirectionalValue: number; maxResidualUsd: number };
  note: string;
}

const round = (value: number, digits = 2): number => {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};

const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), max);

const finite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

const signedUsd = (value: number): string =>
  `${value >= 0 ? '+' : '-'}$${Math.abs(value).toFixed(2)}`;

const toInventoryTrades = (rows: PredictionTrade[]): InventoryTrade[] =>
  rows.map((row) => ({
    outcome: row.outcome as Outcome,
    side: row.side as InventoryTrade['side'],
    shares: row.shares,
    price: row.price,
    createdAt: row.createdAt,
  }));

/** Caminhada no livro para comprar `shares`, exigindo profundidade total. */
function walkAsksLevels(
  asks: BookLevel[],
  shares: number,
): { avgPrice: number; costUsd: number; impactPct: number } | null {
  const filled = fillAtSize(asks, shares);
  if (!filled || filled.size + 1e-9 < shares) return null;
  const best = asks[0]?.price ?? filled.avgPrice;
  return {
    avgPrice: round(filled.avgPrice, 4),
    costUsd: round(filled.cost, 2),
    impactPct: best > 0 ? round(((filled.avgPrice - best) / best) * 100, 2) : 0,
  };
}

/**
 * Profundidade por faixa de preço do ask (probabilidade): "early" são cotas
 * baratas (< 0.34), "mid" o miolo (0.34–0.66) e "late" as caras (> 0.66).
 */
function depthBuckets(levels: BookLevel[]): { early: number; mid: number; late: number } {
  let early = 0;
  let mid = 0;
  let late = 0;
  for (const level of levels) {
    if (!finite(level.price) || !finite(level.size)) continue;
    if (level.price < 0.34) early += level.size;
    else if (level.price <= 0.66) mid += level.size;
    else late += level.size;
  }
  return { early: round(early, 2), mid: round(mid, 2), late: round(late, 2) };
}

/** Caminhada no livro de compra (bids) para vender `shares` sem inventar preço. */
function walkBids(
  bids: Array<{ price: number; size: number }>,
  shares: number,
): { avgPrice: number; costUsd: number; impactPct: number } | null {
  const levels = bids
    .filter((level) => finite(level.price) && finite(level.size) && level.size > 0)
    .sort((a, b) => b.price - a.price);
  if (!levels.length || shares <= 0) return null;

  let remaining = shares;
  let filled = 0;
  let cost = 0;
  for (const level of levels) {
    const take = Math.min(remaining, level.size);
    cost += take * level.price;
    filled += take;
    remaining -= take;
    if (remaining <= 0) break;
  }
  if (filled <= 0) return null;

  const avgPrice = cost / filled;
  const best = levels[0].price;
  return {
    avgPrice: round(avgPrice, 4),
    costUsd: round(cost, 2),
    impactPct: best > 0 ? round(((best - avgPrice) / best) * 100, 2) : 0,
  };
}

@Injectable()
export class DeskService {
  private readonly logger = new Logger(DeskService.name);
  private readonly states = new Map<string, DeskState>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly polymarket: PolymarketService,
  ) {}

  // ---------------------------------------------------------------------------
  // Leitura principal: desk + ciclo automático + settlement
  // ---------------------------------------------------------------------------

  /**
   * Cron: mantém a mesa operando 24/7 em paper (sem depender de alguém abrir
   * a página). Varre os tenants com carteira (ou todos no modo local), os 4
   * ativos e as 2 janelas; o ciclo em si continua protegido pelo throttle de
   * 5s e pela config efetiva.
   */
  @Cron('*/1 * * * *')
  async autoRunAll(): Promise<void> {
    if (process.env.ENABLE_CRON === 'false') return;
    if (process.env.PREDICTION_AUTO === 'false') return;
    if (process.env.PREDICTION_TOURNAMENT === 'true') return;
    try {
      // No desktop/lite o banco é de um único usuário e pode não ter carteira
      // cadastrada; nesse modo a mesa roda para todos os tenants locais.
      const liteMode =
        process.env.WSI_DESKTOP === 'lite' || process.env.AUTH_ENABLED === 'false';
      const tenants = await this.prisma.tenant.findMany({
        where: liteMode ? {} : { portfolios: { some: {} } },
        select: { id: true },
      });
      for (const tenant of tenants) {
        for (const asset of ASSETS) {
          for (const marketWindow of WINDOWS) {
            await this.desk(tenant.id, asset, marketWindow).catch((error) =>
              this.logger.warn(
                `prediction ${asset}/${marketWindow}: ${(error as Error).message.slice(0, 90)}`,
              ),
            );
          }
        }
      }
    } catch (error) {
      this.logger.warn(`prediction auto-run: ${(error as Error).message.slice(0, 90)}`);
    }
  }

  async desk(tenantId: string, assetInput = 'BTC', windowInput = '5m'): Promise<DeskSnapshot> {
    const { asset, window } = this.normalize(assetInput, windowInput);
    const state = this.stateFor(tenantId, asset, window);
    const config = await this.effectiveConfig(tenantId);

    const rows = await this.safeMarkets(asset, window, state);
    await this.settleExpired(tenantId, asset, window, state, rows);
    const market = this.pickMarket(rows);
    await this.autoCycle(tenantId, asset, window, state, config, market, false);

    const trades = await this.tradesFor(tenantId, asset, window);
    const inventory = computeInventory(toInventoryTrades(trades));
    const wallet = await this.wallet(tenantId);
    const payoff = payoffAtResolution(inventory);
    const askCurve = await this.buildAskCurve(market, config);
    const phase = await this.buildPhase(tenantId, asset, window, inventory);

    return {
      asset,
      window,
      asOf: new Date().toISOString(),
      strategy: {
        name: 'HFT DIRECTIONAL + DYNAMIC HEDGE',
        mode: 'PAPER',
        auto: process.env.PREDICTION_AUTO !== 'false',
      },
      config: this.configView(config),
      market,
      feed: state.feed.slice(-FEED_SIZE),
      wallet,
      inventory,
      payoff: { ifUpUsd: payoff.ifUpUsd, ifDownUsd: payoff.ifDownUsd },
      opportunities: this.buildOpportunities(market, inventory, wallet),
      askCurve,
      phase,
      note: NOTE,
    };
  }

  async feed(tenantId: string, assetInput = 'BTC', windowInput = '5m', limitInput = 30) {
    const { asset, window } = this.normalize(assetInput, windowInput);
    const state = this.stateFor(tenantId, asset, window);
    const limit = clamp(Math.trunc(Number(limitInput) || 30), 1, FEED_SIZE);
    return {
      asset,
      window,
      asOf: new Date().toISOString(),
      feed: state.feed.slice(-limit),
      note: NOTE,
    };
  }

  // ---------------------------------------------------------------------------
  // Ordem manual (paper): compra/venda no livro simulado
  // ---------------------------------------------------------------------------

  async trade(
    tenantId: string,
    input: {
      asset?: string;
      window?: string;
      outcome?: string;
      side?: string;
      shares?: number;
    },
  ) {
    const { asset, window } = this.normalize(input.asset, input.window);
    const outcome = String(input.outcome || '').toUpperCase();
    const side = String(input.side || '').toUpperCase();
    const shares = Math.trunc(Number(input.shares));

    if (outcome !== 'UP' && outcome !== 'DOWN') {
      throw new BadRequestException('outcome deve ser UP ou DOWN.');
    }
    if (side !== 'BUY' && side !== 'SELL') {
      throw new BadRequestException('side deve ser BUY ou SELL.');
    }
    if (!Number.isFinite(shares) || shares <= 0) {
      throw new BadRequestException('shares deve ser inteiro positivo.');
    }

    const state = this.stateFor(tenantId, asset, window);
    const rows = await this.safeMarkets(asset, window, state);
    await this.settleExpired(tenantId, asset, window, state, rows);
    const market = this.pickMarket(rows);
    if (!market) throw new NotFoundException('Mercado indisponível para este ativo/janela.');

    const result =
      side === 'BUY'
        ? await this.manualBuy(tenantId, asset, window, state, market, outcome, shares)
        : await this.manualSell(tenantId, asset, window, state, market, outcome, shares);

    const trades = await this.tradesFor(tenantId, asset, window);
    const inventory = computeInventory(toInventoryTrades(trades));

    return {
      ...result,
      market,
      inventory,
      note: NOTE,
    };
  }

  // ---------------------------------------------------------------------------
  // Ciclo manual (mesmo motor do auto, sem o gate de 5s)
  // ---------------------------------------------------------------------------

  async runStrategy(tenantId: string, assetInput = 'BTC', windowInput = '5m') {
    const { asset, window } = this.normalize(assetInput, windowInput);
    const state = this.stateFor(tenantId, asset, window);
    const config = await this.effectiveConfig(tenantId);

    const rows = await this.safeMarkets(asset, window, state, true);
    await this.settleExpired(tenantId, asset, window, state, rows);
    const market = this.pickMarket(rows);
    const decision = await this.autoCycle(tenantId, asset, window, state, config, market, true);

    return {
      asset,
      window,
      asOf: new Date().toISOString(),
      actions: decision?.actions ?? [],
      market,
      feed: state.feed.slice(-30),
      config: this.configView(config),
      note: NOTE,
    };
  }

  // ---------------------------------------------------------------------------
  // Config dinâmica (auto-melhoria) com fallback defensivo
  // ---------------------------------------------------------------------------

  /**
   * Config efetiva: lê `PredictionModelState.config` do tenant e sobrescreve
   * apenas os campos numéricos válidos. Qualquer ausência/erro cai nos defaults.
   */
  private async effectiveConfig(tenantId: string): Promise<StrategyConfig> {
    const config: StrategyConfig = { ...DEFAULT_STRATEGY_CONFIG };

    try {
      const store = (this.prisma as any).predictionModelState;
      if (!store || typeof store.findUnique !== 'function') return config;

      const row = await store.findUnique({ where: { tenantId } });
      const raw = row?.config;
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return config;

      const numeric = (key: string, min: number, max: number, integer = false) => {
        const value = Number((raw as Record<string, unknown>)[key]);
        if (!Number.isFinite(value) || value < min || value > max) return;
        (config as unknown as Record<string, number>)[key] = integer ? Math.round(value) : value;
      };

      numeric('edgeThreshold', 0.001, 0.5);
      numeric('feeBuffer', 0, 0.2);
      numeric('maxShares', 1, 1_000_000, true);
      numeric('sizeStep', 1, 100_000, true);
      numeric('hedgeRatio', 0, 1);

      // Coerência mínima: maxShares nunca abaixo do lote.
      config.maxShares = Math.max(config.maxShares, config.sizeStep);
      return config;
    } catch (error) {
      this.logger.debug(
        `Config dinâmica indisponível, usando defaults: ${(error as Error)?.message ?? error}`,
      );
      return config;
    }
  }

  private configView(config: StrategyConfig): DeskConfigView {
    return {
      edgeThreshold: config.edgeThreshold,
      feeBuffer: config.feeBuffer,
      maxShares: config.maxShares,
      sizeStep: config.sizeStep,
      hedgeRatio: config.hedgeRatio,
    };
  }

  // ---------------------------------------------------------------------------
  // Mercado: cache curto, meta para settlement, fallback em falha de rede
  // ---------------------------------------------------------------------------

  private stateFor(tenantId: string, asset: string, window: string): DeskState {
    const key = `${tenantId}:${asset}:${window}`;
    let state = this.states.get(key);
    if (!state) {
      state = {
        lastCycleAt: 0,
        lastDecision: null,
        market: null,
        marketAt: 0,
        lastFetchFailed: false,
        feed: [],
        meta: new Map(),
      };
      this.states.set(key, state);
    }
    return state;
  }

  private async safeMarkets(
    asset: Asset,
    window: Window,
    state: DeskState,
    force = false,
  ): Promise<MarketRow[]> {
    if (!force && Date.now() - state.marketAt < CYCLE_MS) {
      return state.market ? [state.market] : [];
    }

    try {
      const rows = (await this.polymarket.upDownMarkets(asset, window)) || [];
      state.marketAt = Date.now();
      state.lastFetchFailed = false;
      for (const row of rows) this.rememberMarket(state, row);
      state.market = this.pickMarket(rows);
      return rows;
    } catch (error) {
      state.lastFetchFailed = true;
      this.logger.warn(
        `Falha ao buscar mercados ${asset}/${window}: ${(error as Error)?.message ?? error}`,
      );
      this.pushFeed(state, 'ERROR', 'MARKET · falha ao ler a Polymarket; usando último estado');
      return state.market ? [state.market] : [];
    }
  }

  private pickMarket(rows: MarketRow[]): MarketRow | null {
    if (!rows.length) return null;
    return rows.find((row) => row.secondsLeft > 0) ?? rows[0] ?? null;
  }

  private rememberMarket(state: DeskState, market: MarketRow): void {
    if (!market?.slug) return;
    const now = Date.now();
    const previous = state.meta.get(market.slug);
    const endAtMs = now + Math.max(0, Number(market.secondsLeft) || 0) * 1000;

    state.meta.set(market.slug, {
      asset: market.asset,
      window: market.window,
      endAtMs,
      lastUpPrice: market.up.price ?? previous?.lastUpPrice ?? null,
      lastDownPrice: market.down.price ?? previous?.lastDownPrice ?? null,
      lastFairUp: Number.isFinite(market.up.fairP) ? market.up.fairP : previous?.lastFairUp ?? null,
      lastSpot: Number.isFinite(market.spot) ? (market.spot as number) : previous?.lastSpot ?? null,
      lastStrike: Number.isFinite(market.strike)
        ? (market.strike as number)
        : previous?.lastStrike ?? null,
      settled: previous?.settled ?? false,
    });

    // Mantém o mapa pequeno: remove os mais antigos quando passa de 60 slugs.
    if (state.meta.size > 60) {
      const oldest = [...state.meta.entries()]
        .sort((a, b) => a[1].endAtMs - b[1].endAtMs)
        .slice(0, state.meta.size - 60);
      for (const [slug] of oldest) state.meta.delete(slug);
    }
  }

  // ---------------------------------------------------------------------------
  // Ciclo automático: decide e executa somente EDGE_BUY (PAPER)
  // ---------------------------------------------------------------------------

  private async autoCycle(
    tenantId: string,
    asset: Asset,
    window: Window,
    state: DeskState,
    config: StrategyConfig,
    market: MarketRow | null,
    force: boolean,
  ): Promise<StrategyDecision | null> {
    if (!market || market.secondsLeft <= 0) return null;
    if (state.lastFetchFailed) return null;
    if (process.env.PREDICTION_AUTO === 'false' && !force) return null;
    if (process.env.PREDICTION_TOURNAMENT === 'true' && !force) return null;
    if (!force && Date.now() - state.lastCycleAt < CYCLE_MS) return state.lastDecision;

    state.lastCycleAt = Date.now();

    try {
      const rows = await this.tradesFor(tenantId, asset, window);
      const inventory = computeInventory(toInventoryTrades(rows));
      const decision = decideActions(this.marketInput(market), inventory, config);
      state.lastDecision = decision;

      for (const action of decision.actions) {
        if (action.execute && action.side === 'BUY' && action.outcome && action.shares > 0) {
          await this.executeBuy(tenantId, asset, window, state, market, action);
          continue;
        }
        // Sugestões/estados também alimentam o feed, sem executar nada.
        this.pushFeed(state, action.action, action.reason);
      }

      return decision;
    } catch (error) {
      this.logger.warn(`Ciclo ${asset}/${window} falhou: ${(error as Error)?.message ?? error}`);
      this.pushFeed(state, 'ERROR', 'CYCLE · falha no ciclo; posição mantida');
      return null;
    }
  }

  private marketInput(market: MarketRow) {
    return {
      up: { price: market.up.price, fairP: market.up.fairP, edge: market.up.edge, zScore: market.up.zScore },
      down: {
        price: market.down.price,
        fairP: market.down.fairP,
        edge: market.down.edge,
        zScore: market.down.zScore,
      },
      secondsLeft: market.secondsLeft,
      bookStatus: market.bookStatus,
    };
  }

  private async executeBuy(
    tenantId: string,
    asset: Asset,
    window: Window,
    state: DeskState,
    market: MarketRow,
    action: StrategyAction,
  ): Promise<PredictionTrade | null> {
    const outcome = action.outcome as Outcome;
    const shares = Math.max(1, Math.trunc(action.shares));
    const side = outcome === 'UP' ? market.up : market.down;
    const fill = await this.buyFill(side.tokenId, side.price, shares);
    if (!fill) {
      this.pushFeed(state, 'SKIP', `${action.reason} · livro sem preço, entrada ignorada`);
      return null;
    }

    const trade = await this.prisma.predictionTrade.create({
      data: {
        tenantId,
        asset,
        window,
        marketSlug: market.slug,
        outcome,
        side: 'BUY',
        shares,
        price: fill.price,
        fairPAtEntry: finite(side.fairP) ? side.fairP : null,
        model: this.marketModel(market),
        pricePaid: fill.price,
      },
    });

    this.pushFeed(
      state,
      action.action,
      `${action.reason} · fill ${shares} @ ${fill.price.toFixed(2)} (${fill.source})`,
    );
    return trade;
  }

  /** Preço de compra: caminha o livro real; sem livro, usa o indicativo + spread. */
  private async buyFill(
    tokenId: string,
    indicative: number | null,
    shares: number,
  ): Promise<Fill | null> {
    const book = await this.safeBook(tokenId);
    if (book?.asks?.length) {
      const walk = walkAsksLevels(book.asks, shares);
      if (walk && finite(walk.avgPrice)) {
        return {
          price: round(walk.avgPrice, 4),
          costUsd: round(walk.costUsd, 2),
          impactPct: round(walk.impactPct, 2),
          source: 'book',
        };
      }
    }

    if (!finite(indicative)) return null;
    const price = round(clamp(indicative + INDICATIVE_SPREAD, 0.01, 0.99), 4);
    return {
      price,
      costUsd: round(price * shares, 2),
      impactPct: 0,
      source: 'indicative',
    };
  }

  private async safeBook(tokenId: string) {
    if (!tokenId) return null;
    try {
      return await this.polymarket.book(tokenId);
    } catch (error) {
      this.logger.debug(`Livro indisponível (${tokenId}): ${(error as Error)?.message ?? error}`);
      return null;
    }
  }

  private marketModel(market: MarketRow): string | null {
    const model = (market as unknown as { model?: unknown }).model;
    return typeof model === 'string' ? model : null;
  }

  // ---------------------------------------------------------------------------
  // Settlement automático dos mercados vencidos
  // ---------------------------------------------------------------------------

  private async settleExpired(
    tenantId: string,
    asset: Asset,
    window: Window,
    state: DeskState,
    rows: MarketRow[],
  ): Promise<void> {
    const candidates = new Map<
      string,
      {
        up: number | null;
        down: number | null;
        fairUp: number | null;
        spot: number | null;
        strike: number | null;
      }
    >();

    for (const row of rows) {
      if (!row?.slug) continue;
      if (row.secondsLeft <= 0) {
        candidates.set(row.slug, {
          up: row.up.price,
          down: row.down.price,
          fairUp: Number.isFinite(row.up.fairP) ? row.up.fairP : null,
          spot: Number.isFinite(row.spot) ? (row.spot as number) : null,
          strike: Number.isFinite(row.strike) ? (row.strike as number) : null,
        });
      }
    }

    // Slugs que já saíram da listagem atual: usa o último snapshot em memória.
    const now = Date.now();
    for (const [slug, meta] of state.meta) {
      if (meta.settled || meta.endAtMs > now || candidates.has(slug)) continue;
      candidates.set(slug, {
        up: meta.lastUpPrice,
        down: meta.lastDownPrice,
        fairUp: meta.lastFairUp,
        spot: meta.lastSpot,
        strike: meta.lastStrike,
      });
    }

    for (const [slug, prices] of candidates) {
      const winner = this.winnerOf(prices.up, prices.down, prices.fairUp, prices.spot, prices.strike);
      if (!winner) {
        this.pushFeed(
          state,
          'SETTLEMENT_PENDING',
          `SETTLEMENT PENDING · ${slug} · resultado ainda indisponível`,
        );
        continue;
      }

      const created = await this.settleSlug(tenantId, asset, window, state, slug, winner);
      const meta = state.meta.get(slug);
      if (meta) meta.settled = true;
      if (created === 0) {
        this.logger.debug(`Settlement ${slug}: sem posição aberta.`);
      }
    }
  }

  /**
   * Liquida as posições abertas de um slug com trades sintéticas side=SETTLE.
   * `price` = 1 no outcome vencedor e 0 no perdedor; `pnlUsd` desconta o custo.
   */
  private async settleSlug(
    tenantId: string,
    asset: Asset,
    window: Window,
    state: DeskState,
    slug: string,
    winner: Outcome,
  ): Promise<number> {
    const rows = await this.prisma.predictionTrade.findMany({
      where: { tenantId, asset, window, marketSlug: slug },
      orderBy: { createdAt: 'asc' },
    });
    const positions = settlementPositions(toInventoryTrades(rows), winner, new Date());
    if (!positions.length) return 0;

    const settledAt = new Date();
    for (const position of positions) {
      const shares = Math.max(1, Math.round(position.shares));
      await this.prisma.predictionTrade.create({
        data: {
          tenantId,
          asset,
          window,
          marketSlug: slug,
          outcome: position.outcome,
          side: 'SETTLE',
          shares,
          price: position.price,
          pnlUsd: position.pnlUsd,
          holdSeconds: position.holdSeconds,
          resolvedUp: winner === 'UP',
          settledAt,
        },
      });
      this.pushFeed(
        state,
        'SETTLEMENT',
        `SETTLEMENT ${position.outcome} · pnl ${signedUsd(position.pnlUsd)} · ` +
          `${shares} cotas @ $${position.price.toFixed(2)} (${winner} venceu)`,
      );
    }

    return positions.length;
  }

  /**
   * Vencedor: spot x strike quando o mercado traz os dois campos; sem strike,
   * o outcome com último preço maior; empate cai no fairP. Sem sinal
   * confiável, fica pendente para a próxima leitura.
   */
  private winnerOf(
    upPrice: number | null,
    downPrice: number | null,
    fairUp: number | null,
    spot: number | null = null,
    strike: number | null = null,
  ): Outcome | null {
    if (finite(spot) && finite(strike) && spot !== strike) {
      return spot > strike ? 'UP' : 'DOWN';
    }
    if (finite(upPrice) && finite(downPrice) && upPrice !== downPrice) {
      return upPrice > downPrice ? 'UP' : 'DOWN';
    }
    if (finite(upPrice) && upPrice !== 0.5) return upPrice > 0.5 ? 'UP' : 'DOWN';
    if (finite(downPrice) && downPrice !== 0.5) return downPrice < 0.5 ? 'UP' : 'DOWN';
    if (finite(fairUp) && fairUp !== 0.5) return fairUp > 0.5 ? 'UP' : 'DOWN';
    return null;
  }

  // ---------------------------------------------------------------------------
  // Histórico, carteira e inventário
  // ---------------------------------------------------------------------------

  private async tradesFor(tenantId: string, asset: Asset, window: Window) {
    return this.prisma.predictionTrade.findMany({
      where: { tenantId, asset, window },
      orderBy: { createdAt: 'asc' },
    });
  }

  /** Estatísticas all-time do tenant: realizados (SELL + SETTLE) e atividade. */
  private async wallet(tenantId: string): Promise<WalletStats> {
    const rows = await this.prisma.predictionTrade.findMany({
      where: { tenantId },
      select: {
        side: true,
        shares: true,
        price: true,
        pnlUsd: true,
        holdSeconds: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'asc' },
    });

    const now = Date.now();
    const closed = rows.filter(
      (row) => (row.side === 'SELL' || row.side === 'SETTLE') && finite(row.pnlUsd),
    );
    const pnlAllTime = closed.reduce((sum, row) => sum + (row.pnlUsd as number), 0);
    const wins = closed.filter((row) => (row.pnlUsd as number) > 0).length;
    const notionals = rows
      .map((row) => Math.abs(row.shares * row.price))
      .filter((value) => Number.isFinite(value))
      .sort((a, b) => a - b);
    const holds = rows
      .map((row) => row.holdSeconds)
      .filter((value): value is number => finite(value));

    return {
      pnlAllTime: round(pnlAllTime, 2),
      avgTrade: notionals.length
        ? round(notionals.reduce((sum, value) => sum + value, 0) / notionals.length, 2)
        : 0,
      medianTrade: this.median(notionals),
      tradesPerHour: rows.filter((row) => now - row.createdAt.getTime() <= 60 * 60_000).length,
      winRatePct: closed.length ? round((wins / closed.length) * 100, 1) : 0,
      avgHoldSeconds: holds.length
        ? Math.round(holds.reduce((sum, value) => sum + value, 0) / holds.length)
        : 0,
      active: rows.some((row) => now - row.createdAt.getTime() <= 10 * 60_000),
    };
  }

  private median(sorted: number[]): number {
    if (!sorted.length) return 0;
    const middle = Math.floor(sorted.length / 2);
    return round(
      sorted.length % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle],
      2,
    );
  }

  // ---------------------------------------------------------------------------
  // Painéis do desk: oportunidades, curva de asks e fase
  // ---------------------------------------------------------------------------

  private buildOpportunities(
    market: MarketRow | null,
    inventory: StrategyInventory,
    wallet: WalletStats,
  ): Array<{ label: string; value: string }> {
    const z = (value: number | undefined) => (finite(value) ? value.toFixed(2) : '—');
    const price = (value: number | null | undefined) =>
      finite(value) ? value.toFixed(2) : '—';

    return [
      { label: 'Z-SCORE UP', value: z(market?.up.zScore) },
      { label: 'Z-SCORE DOWN', value: z(market?.down.zScore) },
      { label: 'PREÇO UP / DOWN', value: `${price(market?.up.price)} / ${price(market?.down.price)}` },
      { label: 'SMALLER/LARGER SIDE', value: `${round(inventory.sideRatioPct, 1)}%` },
      {
        label: 'DIRECTIONAL REMAINDER',
        value: `${round(inventory.directionalRemainderPct, 1)}% · $${round(inventory.maxResidualUsd, 2)}`,
      },
      { label: 'PAIR COST (MATCHED SET)', value: price(inventory.cheapSetPrice) },
      { label: 'WIN RATE', value: `${wallet.winRatePct}%` },
      { label: 'TRADES/HR', value: `${wallet.tradesPerHour}` },
    ];
  }

  private async buildAskCurve(
    market: MarketRow | null,
    config: StrategyConfig,
  ): Promise<AskCurve | null> {
    if (!market) return null;
    const book = await this.safeBook(market.up.tokenId);
    if (!book) return null;

    const asks = (book.asks || [])
      .filter((level) => finite(level.price) && finite(level.size) && level.size > 0)
      .sort((a, b) => a.price - b.price);
    const levels = asks.slice(0, 12).map((level) => ({
      price: round(level.price, 4),
      size: round(level.size, 2),
    }));
    const buckets = asks.length
      ? depthBuckets(asks)
      : { early: 0, mid: 0, late: 0 };
    const sampleShares = Math.max(1, config.sizeStep * CURVE_SAMPLE_STEPS);
    const walk = asks.length ? walkAsksLevels(asks, sampleShares) : null;

    return {
      outcome: 'UP',
      levels,
      buckets,
      betterFill: walk
        ? {
            shares: sampleShares,
            avgPrice: round(walk.avgPrice, 4),
            impactPct: round(walk.impactPct, 2),
          }
        : null,
    };
  }

  private async buildPhase(
    tenantId: string,
    asset: Asset,
    window: Window,
    current: StrategyInventory,
  ): Promise<{ points: PhasePoint[]; netDirectionalValue: number; maxResidualUsd: number }> {
    const rows = await this.prisma.predictionTrade.findMany({
      where: { tenantId, window },
      orderBy: { createdAt: 'asc' },
    });

    const rowsByAsset = new Map<string, PredictionTrade[]>();
    for (const row of rows) {
      const bucket = rowsByAsset.get(row.asset) ?? [];
      bucket.push(row);
      rowsByAsset.set(row.asset, bucket);
    }

    const byAsset = new Map<Asset, StrategyInventory>();
    for (const item of ASSETS) {
      if (item === asset) {
        byAsset.set(item, current);
        continue;
      }
      const assetRows = rowsByAsset.get(item) ?? [];
      byAsset.set(item, computeInventory(toInventoryTrades(assetRows)));
    }

    const maxAbs = Math.max(...ASSETS.map((item) => Math.abs(byAsset.get(item)!.netDirectionalUsd)), 0.01);
    const points = ASSETS.map((item) => {
      const inv = byAsset.get(item)!;
      return {
        asset: item,
        x: round((inv.netDirectionalUsd / maxAbs) * 100, 2),
        y: round(inv.directionalRemainderPct, 2),
        size: round(inv.matchedShares, 2),
      };
    });

    return {
      points,
      netDirectionalValue: round(current.netDirectionalUsd, 2),
      maxResidualUsd: round(current.maxResidualUsd, 2),
    };
  }

  // ---------------------------------------------------------------------------
  // Manual buy/sell
  // ---------------------------------------------------------------------------

  private async manualBuy(
    tenantId: string,
    asset: Asset,
    window: Window,
    state: DeskState,
    market: MarketRow,
    outcome: string,
    shares: number,
  ) {
    const side = outcome === 'UP' ? market.up : market.down;
    const fill = await this.buyFill(side.tokenId, side.price, shares);
    if (!fill) throw new BadRequestException('Livro sem preço para executar a compra.');

    const trade = await this.prisma.predictionTrade.create({
      data: {
        tenantId,
        asset,
        window,
        marketSlug: market.slug,
        outcome,
        side: 'BUY',
        shares,
        price: fill.price,
        fairPAtEntry: finite(side.fairP) ? side.fairP : null,
        model: this.marketModel(market),
        pricePaid: fill.price,
      },
    });

    this.pushFeed(
      state,
      'MANUAL_BUY',
      `MANUAL · BUY ${outcome} ${shares} @ ${fill.price.toFixed(2)} (${fill.source})`,
    );
    return { trade, fill, side: 'BUY' as const, outcome };
  }

  private async manualSell(
    tenantId: string,
    asset: Asset,
    window: Window,
    state: DeskState,
    market: MarketRow,
    outcome: string,
    shares: number,
  ) {
    const rows = await this.tradesFor(tenantId, asset, window);
    const inventory = computeInventory(toInventoryTrades(rows));
    const open =
      outcome === 'UP'
        ? { shares: inventory.upShares, avg: inventory.upAvgPrice }
        : { shares: inventory.downShares, avg: inventory.downAvgPrice };

    if (open.shares <= 0) {
      throw new BadRequestException(`Sem posição ${outcome} para vender.`);
    }
    if (shares > open.shares) {
      throw new BadRequestException(
        `Posição ${outcome} insuficiente: ${open.shares} cotas abertas.`,
      );
    }

    const tokenId = outcome === 'UP' ? market.up.tokenId : market.down.tokenId;
    const indicative = outcome === 'UP' ? market.up.price : market.down.price;
    const fill = await this.sellFill(tokenId, indicative, shares);
    if (!fill) throw new BadRequestException('Livro sem preço para executar a venda.');

    const entryMs = averageEntryMs(toInventoryTrades(rows), outcome as Outcome);
    const holdSeconds = entryMs == null ? 0 : Math.max(0, Math.round((Date.now() - entryMs) / 1000));
    const pnlUsd = round(shares * (fill.price - open.avg), 2);

    const trade = await this.prisma.predictionTrade.create({
      data: {
        tenantId,
        asset,
        window,
        marketSlug: market.slug,
        outcome,
        side: 'SELL',
        shares,
        price: fill.price,
        pnlUsd,
        holdSeconds,
      },
    });

    this.pushFeed(
      state,
      'MANUAL_SELL',
      `MANUAL · SELL ${outcome} ${shares} @ ${fill.price.toFixed(2)} · pnl ${signedUsd(pnlUsd)}`,
    );
    return { trade, fill, pnlUsd, holdSeconds, side: 'SELL' as const, outcome };
  }

  private async sellFill(
    tokenId: string,
    indicative: number | null,
    shares: number,
  ): Promise<Fill | null> {
    const book = await this.safeBook(tokenId);
    if (book?.bids?.length) {
      const walk = walkBids(book.bids, shares);
      if (walk) {
        return {
          price: round(walk.avgPrice, 4),
          costUsd: round(walk.costUsd, 2),
          impactPct: round(walk.impactPct, 2),
          source: 'book',
        };
      }
    }

    if (!finite(indicative)) return null;
    const price = round(clamp(indicative - INDICATIVE_SPREAD, 0.01, 0.99), 4);
    return { price, costUsd: round(price * shares, 2), impactPct: 0, source: 'indicative' };
  }

  // ---------------------------------------------------------------------------
  // Utilidades
  // ---------------------------------------------------------------------------

  private pushFeed(state: DeskState, kind: string, text: string): void {
    const last = state.feed[state.feed.length - 1];
    if (last && last.kind === kind && last.text === text) return;
    state.feed.push({ at: new Date().toISOString(), kind, text });
    if (state.feed.length > FEED_SIZE) {
      state.feed.splice(0, state.feed.length - FEED_SIZE);
    }
  }

  private normalize(assetInput?: string, windowInput?: string): { asset: Asset; window: Window } {
    const asset = String(assetInput || 'BTC').trim().toUpperCase();
    if (!ASSETS.includes(asset as Asset)) {
      throw new BadRequestException(`asset deve ser um de ${ASSETS.join(', ')}.`);
    }
    const window = String(windowInput || '5m').trim().toLowerCase();
    if (!WINDOWS.includes(window as Window)) {
      throw new BadRequestException(`window deve ser 5m ou 15m.`);
    }
    return { asset: asset as Asset, window: window as Window };
  }
}
