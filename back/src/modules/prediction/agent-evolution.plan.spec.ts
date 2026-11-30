import { normalizeConfig } from './agent.config';
import { directedConfig, EvolutionTrade } from './agent-evolution.plan';
import { AgentSummary } from './agent.types';

function parent(overrides: Partial<AgentSummary> = {}): AgentSummary {
  return {
    id: 'a1',
    tenantId: 'tenant-1',
    name: 'Alpha',
    kind: 'quant',
    status: 'ACTIVE',
    generation: 1,
    parentId: null,
    prompt: 'tese',
    config: normalizeConfig('quant'),
    initialBankroll: 1000,
    cash: 1000,
    equity: 1000,
    openCostUsd: 0,
    pnlUsd: 0,
    roiPct: 0,
    trades: 0,
    settled: 0,
    wins: 0,
    losses: 0,
    winRatePct: 0,
    brier: null,
    drawdownPct: 0,
    score: 0,
    readiness: { ready: false, checks: [] },
    lastRunAt: null,
    lastDecisionAt: null,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

function settle(
  outcome: string,
  pnl: number,
  price: number,
  asset = 'BTC',
  fairP = 0.7,
): EvolutionTrade {
  return {
    outcome,
    side: 'SETTLE',
    shares: 10,
    price: 1,
    costUsd: price * 10,
    pnlUsd: pnl,
    fairPAtEntry: fairP,
    resolvedUp: outcome === 'UP',
    asset,
    window: '5m',
  };
}

describe('directedConfig', () => {
  it('ataca o lado perdedor primeiro', () => {
    const trades = [
      ...Array.from({ length: 10 }, () => settle('DOWN', -3, 0.5)),
      ...Array.from({ length: 10 }, () => settle('UP', 2, 0.5)),
    ];
    const result = directedConfig(parent(), trades, () => 0.5);
    expect(result.config.downEdgePenalty).toBeGreaterThan(0);
    expect(result.reason).toContain('DOWN');
  });

  it('concentra a faixa quando 0,40–0,60 é o pior bucket', () => {
    const trades = [
      ...Array.from({ length: 10 }, () => settle('UP', -3, 0.5, 'BTC', 0.5)),
      ...Array.from({ length: 10 }, () => settle('UP', 2, 0.7, 'BTC', 0.7)),
    ];
    const result = directedConfig(parent(), trades, () => 0.5);
    expect(result.config.minPrice).toBeGreaterThanOrEqual(0.55);
    expect(result.reason).toContain('0,40–0,60');
  });
});
