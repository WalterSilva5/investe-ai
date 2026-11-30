/**
 * Contabilidade pura de um agente PAPER.
 *
 * Deriva caixa, equity, PnL realizado, posições abertas, Brier e drawdown
 * apenas das trades persistidas — sem confiar em campos cacheados. Assim o
 * ranking continua correto mesmo após restart, settlement retroativo ou
 * importação de histórico.
 */

export interface LedgerTrade {
  marketSlug: string;
  outcome: string;
  side: string;
  shares: number;
  price: number;
  costUsd?: number | null;
  proceedsUsd?: number | null;
  pnlUsd?: number | null;
  fairPAtEntry?: number | null;
  resolvedUp?: boolean | null;
  settledAt?: Date | string | null;
  createdAt: Date | string;
}

export interface LedgerOpenPosition {
  marketSlug: string;
  outcome: string;
  shares: number;
  costUsd: number;
  avgPrice: number;
  fairPAtEntry: number | null;
}

export interface LedgerResult {
  tradesCount: number;
  settled: number;
  wins: number;
  losses: number;
  openCostUsd: number;
  realizedPnlUsd: number;
  cash: number;
  equity: number;
  brier: number | null;
  winRatePct: number;
  drawdownPct: number;
  openPositions: LedgerOpenPosition[];
}

export interface RecentMetrics {
  settled: number;
  wins: number;
  losses: number;
  winRatePct: number;
  roiPct: number;
  brier: number | null;
  drawdownPct: number;
  /** Limite inferior de Wilson (95%) para o win rate, em %. */
  wilsonLowerPct: number;
}

export const RECENT_SETTLES = 20;

/**
 * Métricas do holdout recente (últimas N liquidações).
 *
 * O ranking do torneio usa esta janela para não promover um agente por causa
 * de trades antigos ou de uma amostra minúscula. O limite de Wilson ancora o
 * win rate no pior caso estatístico razoável.
 */
export function computeRecentMetrics(
  trades: LedgerTrade[],
  initialBankroll: number,
  limit = RECENT_SETTLES,
): RecentMetrics {
  const settled = trades
    .filter((trade) => {
      const side = String(trade.side || '').toUpperCase();
      return side === 'SETTLE' || side === 'SELL';
    })
    .sort(
      (a, b) =>
        timeOf(b.settledAt ?? b.createdAt) - timeOf(a.settledAt ?? a.createdAt),
    )
    .slice(0, Math.max(1, limit))
    .sort(
      (a, b) =>
        timeOf(a.settledAt ?? a.createdAt) - timeOf(b.settledAt ?? b.createdAt),
    );

  let wins = 0;
  let losses = 0;
  let pnl = 0;
  let cost = 0;
  let brierSum = 0;
  let brierCount = 0;
  let equity = initialBankroll;
  let peak = initialBankroll;
  let maxDrawdown = 0;

  for (const trade of settled) {
    const shares = Math.max(0, Math.round(Number(trade.shares) || 0));
    const tradeCost = finite(trade.costUsd, 0);
    const tradePnl = finite(
      trade.pnlUsd,
      finite(trade.proceedsUsd, 0) - tradeCost,
    );
    pnl += tradePnl;
    cost += tradeCost;
    if (tradePnl > 0) wins += 1;
    else if (tradePnl < 0) losses += 1;

    if (finite(trade.fairPAtEntry, -1) >= 0 && trade.resolvedUp != null) {
      const outcomeUp = String(trade.outcome).toUpperCase() === 'UP';
      const observed = Boolean(trade.resolvedUp) === outcomeUp ? 1 : 0;
      brierSum += (finite(trade.fairPAtEntry, 0.5) - observed) ** 2;
      brierCount += 1;
    }

    equity += tradePnl;
    peak = Math.max(peak, equity);
    if (peak > 0) maxDrawdown = Math.max(maxDrawdown, ((peak - equity) / peak) * 100);
    void shares;
  }

  const n = settled.length;
  return {
    settled: n,
    wins,
    losses,
    winRatePct: n ? round((wins / n) * 100, 2) : 0,
    roiPct: cost > 0 ? round((pnl / cost) * 100, 2) : 0,
    brier: brierCount ? round(brierSum / brierCount, 4) : null,
    drawdownPct: round(maxDrawdown, 2),
    wilsonLowerPct: wilsonLowerPct(wins, n),
  };
}

/** Limite inferior do intervalo de Wilson (95%) para uma proporção. */
export function wilsonLowerPct(wins: number, n: number, z = 1.96): number {
  if (!n) return 0;
  const p = Math.min(1, Math.max(0, wins / n));
  const z2 = z * z;
  const denom = 1 + z2 / n;
  const center = p + z2 / (2 * n);
  const margin = z * Math.sqrt((p * (1 - p) + z2 / (4 * n)) / n);
  return round(Math.max(0, (center - margin) / denom) * 100, 2);
}

export function computeLedger(
  trades: LedgerTrade[],
  initialBankroll: number,
): LedgerResult {
  const ordered = [...trades].sort((a, b) => timeOf(a.createdAt) - timeOf(b.createdAt));
  const positions = new Map<string, { shares: number; cost: number; fairSum: number }>();
  let openCost = 0;
  let realized = 0;
  let tradesCount = 0;
  let settled = 0;
  let wins = 0;
  let losses = 0;
  let brierSum = 0;
  let brierCount = 0;
  let peak = initialBankroll;
  let maxDrawdown = 0;
  let equity = initialBankroll;

  for (const trade of ordered) {
    const side = String(trade.side || '').toUpperCase();
    const shares = Math.max(0, Math.round(Number(trade.shares) || 0));
    const price = finite(trade.price, 0);
    const key = `${trade.marketSlug}:${trade.outcome}`;

    if (side === 'BUY') {
      const cost = finite(trade.costUsd, shares * price);
      tradesCount += 1;
      openCost += cost;
      const current = positions.get(key) ?? { shares: 0, cost: 0, fairSum: 0 };
      current.shares += shares;
      current.cost += cost;
      current.fairSum += finite(trade.fairPAtEntry, 0) * shares;
      positions.set(key, current);
      continue;
    }

    if (side === 'SELL' || side === 'SETTLE') {
      const cost = finite(trade.costUsd, 0);
      const pnl = finite(trade.pnlUsd, finite(trade.proceedsUsd, 0) - cost);
      settled += 1;
      openCost = Math.max(0, openCost - cost);
      realized += pnl;
      if (pnl > 0) wins += 1;
      else if (pnl < 0) losses += 1;

      if (finite(trade.fairPAtEntry, -1) >= 0 && trade.resolvedUp != null) {
        const outcomeUp = String(trade.outcome).toUpperCase() === 'UP';
        const observed = Boolean(trade.resolvedUp) === outcomeUp ? 1 : 0;
        const fair = finite(trade.fairPAtEntry, 0.5);
        brierSum += (fair - observed) ** 2;
        brierCount += 1;
      }

      const current = positions.get(key);
      if (current) {
        current.shares = Math.max(0, current.shares - shares);
        current.cost = Math.max(0, current.cost - cost);
        if (current.shares === 0) positions.delete(key);
      }

      equity = initialBankroll + realized;
      peak = Math.max(peak, equity);
      const drawdown = peak > 0 ? ((peak - equity) / peak) * 100 : 0;
      maxDrawdown = Math.max(maxDrawdown, drawdown);
    }
  }

  const openPositions: LedgerOpenPosition[] = [...positions.entries()]
    .filter(([, value]) => value.shares > 0)
    .map(([key, value]) => {
      const [marketSlug, outcome] = splitKey(key);
      return {
        marketSlug,
        outcome,
        shares: value.shares,
        costUsd: round(value.cost, 2),
        avgPrice: round(value.cost / Math.max(1, value.shares), 4),
        fairPAtEntry: value.shares > 0 ? round(value.fairSum / value.shares, 4) : null,
      };
    });

  const cash = initialBankroll - openCost + realized;
  const finalEquity = initialBankroll + realized;

  return {
    tradesCount,
    settled,
    wins,
    losses,
    openCostUsd: round(openCost, 2),
    realizedPnlUsd: round(realized, 2),
    cash: round(cash, 2),
    equity: round(finalEquity, 2),
    brier: brierCount ? round(brierSum / brierCount, 4) : null,
    winRatePct: settled ? round((wins / settled) * 100, 2) : 0,
    drawdownPct: round(maxDrawdown, 2),
    openPositions,
  };
}

function splitKey(key: string): [string, string] {
  const index = key.lastIndexOf(':');
  return index >= 0 ? [key.slice(0, index), key.slice(index + 1)] : [key, ''];
}

function finite(value: number | null | undefined, fallback: number): number {
  return Number.isFinite(value) ? (value as number) : fallback;
}

function round(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function timeOf(value: Date | string): number {
  return value instanceof Date ? value.getTime() : new Date(value).getTime();
}
