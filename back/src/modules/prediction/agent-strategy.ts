/**
 * Helpers puros do runner e da evolução dos agentes PAPER.
 *
 * Nada aqui faz I/O: o runner lê mercado, livro e Prisma; este arquivo concentra
 * as contas de sizing, fill simulado, settlement e escolha de lado. Manter as
 * regras puras deixa o comportamento testável sem mock de rede.
 */

import { configToStrategyConfig } from './agent.config';
import { LedgerTrade } from './agent.ledger';
import { AgentConfig, AgentWindow } from './agent.types';
import { fillAtSize, OrderBook } from './book';
import { MarketRow } from './polymarket.service';
import {
  InventoryTrade,
  Outcome,
  StrategyDecision,
  StrategyInventory,
  StrategyMarketInput,
  computeInventory,
  decideActions,
  settlementPositions,
  sizeForEdge,
} from './strategy';

/** Duração de cada janela Up/Down, em segundos. */
export const WINDOW_SECONDS: Record<AgentWindow, number> = { '5m': 300, '15m': 900 };

/** Spread aplicado quando a CLOB não devolve livro (mesmo do desk). */
export const INDICATIVE_SPREAD = 0.01;

/** Quantos slugs o runner lembra para liquidar mercados que saíram do feed. */
export const MAX_TRACKED_SLUGS = 200;

/** Linha de trade do agente com o contexto do mercado (asset/window). */
export interface AgentTradeRow extends LedgerTrade {
  asset: string;
  window: string;
}

/** Liquidação planejada de uma posição aberta (vira uma trade SETTLE). */
export interface SettlementPlan {
  asset: string;
  window: string;
  outcome: Outcome;
  shares: number;
  price: number;
  costUsd: number;
  proceedsUsd: number;
  pnlUsd: number;
  holdSeconds: number;
  fairPAtEntry: number | null;
}

/** Entrada escolhida antes dos gates de preço/caixa do runner. */
export interface EntryCandidate {
  outcome: Outcome;
  /** Cotas desejadas; o runner ainda aplica banca, caixa e faixa de preço. */
  shares: number;
  source: 'quant' | 'contrarian' | 'llm';
}

/** Preço efetivo de uma compra PAPER (livro real ou indicativo + spread). */
export interface FillResult {
  price: number;
  costUsd: number;
  source: 'book' | 'indicative';
}

const finite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), max);

const round = (value: number, digits = 2): number => {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};

/** Converte as trades persistidas para o formato do motor de estratégia. */
export function toInventoryTrades(trades: LedgerTrade[]): InventoryTrade[] {
  return trades.map((trade) => ({
    outcome: trade.outcome as Outcome,
    side: trade.side as InventoryTrade['side'],
    shares: trade.shares,
    price: trade.price,
    createdAt: trade.createdAt,
  }));
}

/** Snapshot de mercado no vocabulário do motor de estratégia. */
export function marketInputOf(market: MarketRow): StrategyMarketInput {
  return {
    up: {
      price: market.up.price,
      fairP: market.up.fairP,
      edge: market.up.edge,
      zScore: market.up.zScore,
    },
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

/**
 * Encolhe o fair value em direção ao preço de mercado.
 *
 * O modelo HAR+Student-t é útil, mas fica overconfident em edges extremos.
 * `alpha=1` mantém o fairP cru; `alpha<1` faz uma média com o preço (o mercado
 * como prior bayesiano), reduzindo entradas grandes demais.
 */
export function shrinkMarket(market: MarketRow, alpha: number): MarketRow {
  const a = clamp(finite(alpha) ? alpha : 1, 0, 1);
  if (a >= 0.999) return market;

  const upPrice = finite(market.up.price) ? market.up.price : market.up.fairP;
  const downPrice = finite(market.down.price) ? market.down.price : market.down.fairP;
  let up = upPrice + a * (market.up.fairP - upPrice);
  let down = downPrice + a * (market.down.fairP - downPrice);
  const total = up + down;
  if (finite(total) && total > 0) {
    up /= total;
    down /= total;
  }

  return {
    ...market,
    up: {
      ...market.up,
      fairP: up,
      edge: finite(market.up.price) ? up - market.up.price : market.up.edge,
    },
    down: {
      ...market.down,
      fairP: down,
      edge: finite(market.down.price) ? down - market.down.price : market.down.edge,
    },
  };
}

/** Segundos decorridos da janela (duração total - tempo restante). */
export function elapsedSeconds(market: MarketRow): number {
  const total = WINDOW_SECONDS[market.window] ?? 0;
  return Math.max(0, total - Math.max(0, market.secondsLeft));
}

/** Preço dentro da faixa executável configurada pelo agente. */
export function priceInBand(price: number | null, config: AgentConfig): boolean {
  return finite(price) && price >= config.minPrice && price <= config.maxPrice;
}

/**
 * Média ponderada do fairP de entrada das BUY de um outcome.
 * É o que vai na SETTLE para o Brier continuar usando a probabilidade original.
 */
export function weightedFairP(trades: LedgerTrade[], outcome: string): number | null {
  let shares = 0;
  let weighted = 0;
  for (const trade of trades) {
    if (String(trade.side).toUpperCase() !== 'BUY') continue;
    if (String(trade.outcome).toUpperCase() !== outcome) continue;
    const qty = Math.max(0, Number(trade.shares) || 0);
    const fair = Number(trade.fairPAtEntry);
    if (!qty || !Number.isFinite(fair)) continue;
    shares += qty;
    weighted += fair * qty;
  }
  return shares > 0 ? round(weighted / shares, 4) : null;
}

/**
 * Planeja as liquidações de um slug vencido.
 *
 * `price` é $1 no outcome vencedor e $0 no perdedor; o custo vem do preço médio
 * das cotas ainda abertas (o que já foi liquidado antes não entra de novo).
 */
export function planSettlement(
  trades: AgentTradeRow[],
  winner: Outcome,
  at: Date | string | number = new Date(),
): SettlementPlan[] {
  if (!trades.length) return [];
  const inventory = computeInventory(toInventoryTrades(trades));
  const positions = settlementPositions(toInventoryTrades(trades), winner, at);
  const meta = trades[0];
  const plans: SettlementPlan[] = [];

  for (const position of positions) {
    const shares = Math.max(1, Math.round(position.shares));
    const avgPrice = position.outcome === 'UP' ? inventory.upAvgPrice : inventory.downAvgPrice;
    const costUsd = round(shares * avgPrice, 2);
    const proceedsUsd = round(shares * position.price, 2);
    plans.push({
      asset: meta.asset,
      window: meta.window,
      outcome: position.outcome,
      shares,
      price: position.price,
      costUsd,
      proceedsUsd,
      pnlUsd: round(proceedsUsd - costUsd, 2),
      holdSeconds: position.holdSeconds,
      fairPAtEntry: weightedFairP(trades, position.outcome),
    });
  }

  return plans;
}

/**
 * Vencedor do mercado: spot x strike quando disponível; sem strike, o outcome
 * com último preço maior; empate cai no fairP. Sem sinal, fica pendente.
 */
export function winnerOf(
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

/** Ação primária executável do motor (só EDGE_BUY_* entra sozinha). */
export function edgeEntry(decision: StrategyDecision): EntryCandidate | null {
  const primary = decision.primary;
  if (primary.action !== 'EDGE_BUY_UP' && primary.action !== 'EDGE_BUY_DOWN') return null;
  if (!primary.execute || primary.side !== 'BUY' || !primary.outcome) return null;
  const shares = Math.floor(primary.shares);
  if (shares <= 0) return null;
  return { outcome: primary.outcome, shares, source: 'quant' };
}

/**
 * Entrada contrária: compra o lado com edge mais negativo (o mercado "carregou"
 * demais aquele outcome), desde que o desvio absoluto supere o threshold e o
 * preço esteja na faixa. O tamanho reaproveita o passo do lado primário.
 */
export function contrarianEntry(
  decision: StrategyDecision,
  market: MarketRow,
  config: AgentConfig,
): EntryCandidate | null {
  const sides: Array<{ outcome: Outcome; netEdge: number | null; price: number | null }> = [
    { outcome: 'UP', netEdge: decision.netEdges.up, price: market.up.price },
    { outcome: 'DOWN', netEdge: decision.netEdges.down, price: market.down.price },
  ];

  const candidates = sides
    .filter((side) => finite(side.netEdge) && side.netEdge < 0)
    .filter((side) => Math.abs(side.netEdge as number) >= config.edgeThreshold)
    .filter((side) => priceInBand(side.price, config))
    .sort((a, b) => (a.netEdge as number) - (b.netEdge as number));

  const chosen = candidates[0];
  if (!chosen || !finite(chosen.netEdge)) return null;

  const primaryShares =
    decision.primary.action === 'EDGE_BUY_UP' || decision.primary.action === 'EDGE_BUY_DOWN'
      ? Math.floor(decision.primary.shares)
      : 0;
  const shares =
    primaryShares >= config.minShares
      ? primaryShares
      : Math.floor(sizeForEdge(Math.abs(chosen.netEdge), configToStrategyConfig(config)));
  if (shares <= 0) return null;

  return { outcome: chosen.outcome, shares, source: 'contrarian' };
}

/**
 * Tamanho da compra: respeita risco por entrada (% do equity), caixa disponível
 * e o teto de cotas. Devolve null quando não cabe o lote mínimo.
 */
export function sizeEntry(input: {
  price: number;
  cash: number;
  equity: number;
  config: AgentConfig;
  desiredShares?: number;
}): number | null {
  const { price, config } = input;
  if (!finite(price) || price <= 0 || price >= 1) return null;

  const equity = Math.max(0, Number(input.equity) || 0);
  const cash = Math.max(0, Number(input.cash) || 0);
  const riskCap = Math.floor((equity * config.riskPct) / 100 / price);
  const cashCap = Math.floor(cash / price);
  const desired = finite(input.desiredShares)
    ? Math.floor(input.desiredShares)
    : config.maxShares;
  const shares = Math.min(config.maxShares, riskCap, cashCap, Math.max(0, desired));

  if (shares < Math.max(1, config.minShares)) return null;
  return shares;
}

/**
 * Fill da compra PAPER: caminha os asks reais e exige profundidade total; sem
 * livro (ou com profundidade insuficiente), usa o preço indicativo + spread.
 */
export function resolveBuyFill(
  book: OrderBook | null,
  indicative: number | null,
  shares: number,
): FillResult | null {
  if (shares <= 0) return null;

  if (book?.asks?.length) {
    const asks = [...book.asks].sort((a, b) => a.price - b.price);
    const filled = fillAtSize(asks, shares);
    if (filled && filled.size + 1e-9 >= shares) {
      const price = round(filled.avgPrice, 4);
      if (price > 0 && price < 1) {
        return { price, costUsd: round(shares * price, 2), source: 'book' };
      }
    }
  }

  if (!finite(indicative)) return null;
  const price = round(clamp(indicative + INDICATIVE_SPREAD, 0.01, 0.99), 4);
  return { price, costUsd: round(shares * price, 2), source: 'indicative' };
}

/** Decide a entrada quantitativa (edge ou contrária) para o mercado atual. */
export function quantEntry(
  market: MarketRow,
  inventory: StrategyInventory,
  config: AgentConfig,
): EntryCandidate | null {
  const decision = decideActions(
    marketInputOf(market),
    inventory,
    configToStrategyConfig(config),
  );
  return config.contrarian ? contrarianEntry(decision, market, config) : edgeEntry(decision);
}
