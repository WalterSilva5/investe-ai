import { computeRecentMetrics, wilsonLowerPct } from './agent.ledger';

const trade = (pnl: number, extra: Record<string, unknown> = {}) => ({
  marketSlug: 'slug',
  outcome: 'UP',
  side: 'SETTLE',
  shares: 10,
  price: 1,
  costUsd: 10,
  proceedsUsd: 10 + pnl,
  pnlUsd: pnl,
  fairPAtEntry: 0.7,
  resolvedUp: true,
  createdAt: new Date('2026-01-01T00:00:00Z'),
  ...extra,
});

describe('agent ledger recente', () => {
  it('calcula janela recente, ROI, Brier e Wilson', () => {
    const trades = [
      trade(5),
      trade(-5),
      trade(5),
      trade(5),
      trade(5),
    ];
    const recent = computeRecentMetrics(trades, 1000, 20);

    expect(recent.settled).toBe(5);
    expect(recent.wins).toBe(4);
    expect(recent.losses).toBe(1);
    expect(recent.winRatePct).toBe(80);
    expect(recent.roiPct).toBe(30);
    expect(recent.brier).toBeCloseTo(0.09, 4);
    expect(recent.wilsonLowerPct).toBeGreaterThan(0);
    expect(recent.wilsonLowerPct).toBeLessThan(80);
  });

  it('limita a janela às últimas N liquidações', () => {
    const trades = Array.from({ length: 25 }, (_, index) =>
      trade(index === 0 ? -10 : 5, {
        createdAt: new Date(1700000000000 + index * 1000),
      }),
    );
    const recent = computeRecentMetrics(trades, 1000, 20);
    expect(recent.settled).toBe(20);
    expect(recent.winRatePct).toBe(100);
  });

  it('Wilson fica abaixo da proporção bruta para amostras pequenas', () => {
    expect(wilsonLowerPct(7, 7)).toBeLessThan(100);
    expect(wilsonLowerPct(0, 0)).toBe(0);
  });
});
