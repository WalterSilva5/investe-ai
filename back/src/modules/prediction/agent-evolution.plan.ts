import {
  AgentConfig,
  AgentSummary,
} from './agent.types';
import { mutateConfig, normalizeConfig } from './agent.config';

/**
 * Mutação dirigida da evolução.
 *
 * Em vez de sortear um parâmetro, olha o histórico recente do pai e ataca o
 * pior bucket: lado (UP/DOWN), faixa de edge, faixa de preço ou ativo. É uma
 * busca local guiada por resultado, não um chute aleatório.
 */
export interface EvolutionTrade {
  outcome: string;
  side: string;
  shares: number;
  price: number;
  costUsd?: number | null;
  pnlUsd?: number | null;
  fairPAtEntry?: number | null;
  resolvedUp?: boolean | null;
  asset?: string | null;
  window?: string | null;
}

export interface DirectedMutation {
  config: AgentConfig;
  reason: string;
}

interface Stats {
  key: string;
  kind: 'side' | 'edge' | 'price' | 'asset' | 'window';
  value: string;
  n: number;
  wins: number;
  pnl: number;
  winRatePct: number;
}

const MIN_BUCKET = 8;

export function directedConfig(
  parent: AgentSummary,
  trades: EvolutionTrade[],
  rng: () => number = Math.random,
): DirectedMutation {
  const config = normalizeConfig(parent.kind, parent.config);
  const stats = bucketStats(trades);
  const worst = stats
    .filter((item) => item.n >= MIN_BUCKET)
    .sort(
      (a, b) =>
        a.winRatePct - b.winRatePct ||
        a.pnl - b.pnl ||
        b.n - a.n,
    )[0];

  if (!worst) {
    return { config: mutateConfig(config, rng, parent.kind), reason: 'mutação aleatória (sem bucket com amostra)' };
  }

  const next: AgentConfig = {
    ...config,
    assets: [...config.assets],
    windows: [...config.windows],
  };
  const label = `${worst.value} (${worst.wins}/${worst.n} = ${worst.winRatePct.toFixed(1)}%)`;

  if (worst.kind === 'side') {
    if (worst.value === 'DOWN') next.downEdgePenalty += 0.005;
    else next.upEdgePenalty += 0.005;
    return { config: normalizeConfig(parent.kind, next), reason: `pior lado ${label}; +0.005 de edge exigido` };
  }

  if (worst.kind === 'edge') {
    if (worst.value === '> 0,10') {
      next.maxEdge -= 0.005;
      next.probShrink -= 0.05;
      return {
        config: normalizeConfig(parent.kind, next),
        reason: `pior edge ${label}; baixou maxEdge e aumentou shrink`,
      };
    }
    if (worst.value === '0,05–0,10') {
      next.maxEdge -= 0.005;
      return { config: normalizeConfig(parent.kind, next), reason: `pior edge ${label}; baixou maxEdge` };
    }
    next.edgeThreshold += 0.002;
    return { config: normalizeConfig(parent.kind, next), reason: `pior edge ${label}; subiu threshold` };
  }

  if (worst.kind === 'price') {
    if (worst.value === '< 0,20' || worst.value === '0,20–0,40') {
      next.minPrice += 0.05;
      return { config: normalizeConfig(parent.kind, next), reason: `pior faixa ${label}; subiu preço mínimo` };
    }
    if (worst.value === '0,40–0,60') {
      next.minPrice = Math.max(next.minPrice, 0.55);
      next.maxPrice = Math.min(next.maxPrice, 0.8);
      return { config: normalizeConfig(parent.kind, next), reason: `pior faixa ${label}; concentrou em 55–80¢` };
    }
    next.maxPrice -= 0.05;
    return { config: normalizeConfig(parent.kind, next), reason: `pior faixa ${label}; baixou preço máximo` };
  }

  if (worst.kind === 'asset' && next.assets.length > 1) {
    next.assets = next.assets.filter((asset) => asset !== worst.value) as AgentConfig['assets'];
    return { config: normalizeConfig(parent.kind, next), reason: `pior ativo ${label}; removido do universo` };
  }

  if (worst.kind === 'window' && next.windows.length > 1) {
    next.windows = next.windows.filter((window) => window !== worst.value) as AgentConfig['windows'];
    return { config: normalizeConfig(parent.kind, next), reason: `pior janela ${label}; removida` };
  }

  return { config: mutateConfig(config, rng, parent.kind), reason: `mutação aleatória (${label})` };
}

function bucketStats(trades: EvolutionTrade[]): Stats[] {
  const settled = trades.filter(
    (trade) =>
      String(trade.side).toUpperCase() === 'SETTLE' &&
      Number.isFinite(trade.pnlUsd),
  );
  const groups = new Map<string, Stats>();

  const push = (
    kind: Stats['kind'],
    value: string,
    trade: EvolutionTrade,
  ) => {
    const key = `${kind}:${value}`;
    const current =
      groups.get(key) ??
      { key, kind, value, n: 0, wins: 0, pnl: 0, winRatePct: 0 };
    current.n += 1;
    current.pnl += trade.pnlUsd ?? 0;
    if ((trade.pnlUsd ?? 0) > 0) current.wins += 1;
    current.winRatePct = (current.wins / current.n) * 100;
    groups.set(key, current);
  };

  for (const trade of settled) {
    const entry = entryPrice(trade);
    const edge = trade.fairPAtEntry == null ? null : trade.fairPAtEntry - entry;
    push('side', String(trade.outcome).toUpperCase(), trade);
    if (edge != null) {
      push('edge', edgeBucket(edge), trade);
    }
    push('price', priceBucket(entry), trade);
    if (trade.asset) push('asset', String(trade.asset), trade);
    if (trade.window) push('window', String(trade.window), trade);
  }

  return [...groups.values()];
}

function entryPrice(trade: EvolutionTrade): number {
  const shares = Math.max(1, Number(trade.shares) || 0);
  const cost = Number(trade.costUsd);
  if (Number.isFinite(cost) && cost > 0) return cost / shares;
  return Number(trade.price) || 0;
}

function edgeBucket(edge: number): string {
  if (edge > 0.1) return '> 0,10';
  if (edge > 0.05) return '0,05–0,10';
  if (edge >= 0.02) return '0,02–0,05';
  if (edge >= 0) return '0,00–0,02';
  return '< 0,00';
}

function priceBucket(price: number): string {
  if (price < 0.2) return '< 0,20';
  if (price < 0.4) return '0,20–0,40';
  if (price < 0.6) return '0,40–0,60';
  if (price < 0.8) return '0,60–0,80';
  return '≥ 0,80';
}
