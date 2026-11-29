import {
  DEFAULT_STRATEGY_CONFIG,
  InventoryTrade,
  StrategyInventory,
  StrategyMarketInput,
  averageEntryMs,
  computeInventory,
  decideActions,
  payoffAtResolution,
  settlementPositions,
  sizeForEdge,
} from './strategy';

const T0 = Date.UTC(2026, 0, 1, 12, 0, 0);

function trade(
  outcome: 'UP' | 'DOWN',
  side: 'BUY' | 'SELL' | 'SETTLE',
  shares: number,
  price: number,
  minutes = 0,
): InventoryTrade {
  return { outcome, side, shares, price, createdAt: new Date(T0 + minutes * 60_000) };
}

function market(overrides: Partial<StrategyMarketInput> = {}): StrategyMarketInput {
  return {
    up: { price: 0.52, fairP: 0.56 },
    down: { price: 0.48, fairP: 0.46 },
    secondsLeft: 180,
    bookStatus: 'live',
    ...overrides,
  };
}

function inventory(overrides: Partial<StrategyInventory> = {}): StrategyInventory {
  return {
    ...computeInventory([]),
    ...overrides,
  };
}

describe('computeInventory (inventário reconstruído dos trades)', () => {
  it('10 UP a 0.52 + 6 DOWN a 0.46: par 6, residual +4 cotas UP, ratio 60%', () => {
    const inv = computeInventory([trade('UP', 'BUY', 10, 0.52), trade('DOWN', 'BUY', 6, 0.46, 1)]);

    expect(inv.upShares).toBe(10);
    expect(inv.downShares).toBe(6);
    expect(inv.matchedShares).toBe(6);
    expect(inv.matchedPct).toBeCloseTo(37.5, 6); // 6 / 16 cotas abertas
    expect(inv.sideRatioPct).toBeCloseTo(60, 6); // 6 / 10 (menor / maior)
    expect(inv.netDirectionalUsd).toBeCloseTo(2.08, 6); // 4 * 0.52
    expect(inv.maxResidualUsd).toBeCloseTo(2.08, 6);
    expect(inv.directionalRemainderPct).toBeCloseTo(25, 6); // 4 / 16
    expect(inv.cheapSetPrice).toBeCloseTo(0.98, 6); // 0.52 + 0.46
    expect(inv.totalCostUsd).toBeCloseTo(7.96, 6);
  });

  it('venda reduz pelo custo médio e realiza PnL', () => {
    const inv = computeInventory([
      trade('UP', 'BUY', 10, 0.5),
      trade('UP', 'SELL', 4, 0.6, 1),
    ]);

    expect(inv.upShares).toBe(6);
    expect(inv.upAvgPrice).toBeCloseTo(0.5, 6);
    expect(inv.upCostUsd).toBeCloseTo(3, 6);
    expect(inv.realizedPnlUsd).toBeCloseTo(0.4, 6); // 4 * (0.60 - 0.50)
  });

  it('liquidação sintética zera a posição (side SETTLE)', () => {
    const inv = computeInventory([
      trade('UP', 'BUY', 10, 0.52),
      trade('UP', 'SETTLE', 10, 1, 60),
    ]);

    expect(inv.upShares).toBe(0);
    expect(inv.totalCostUsd).toBe(0);
    expect(inv.realizedPnlUsd).toBeCloseTo(4.8, 6);
  });

  it('residual DOWN tem sinal negativo', () => {
    const inv = computeInventory([trade('UP', 'BUY', 4, 0.44), trade('DOWN', 'BUY', 10, 0.48, 1)]);
    expect(inv.netDirectionalUsd).toBeCloseTo(-2.88, 6); // -6 * 0.48
    expect(inv.sideRatioPct).toBeCloseTo(40, 6);
  });
});

describe('payoffAtResolution (bowtie)', () => {
  const inv = computeInventory([trade('UP', 'BUY', 10, 0.52), trade('DOWN', 'BUY', 6, 0.46, 1)]);

  it('UP vence: 10 * $1 - custo total 7.96', () => {
    expect(payoffAtResolution(inv).ifUpUsd).toBeCloseTo(2.04, 6);
  });

  it('DOWN vence: 6 * $1 - custo total 7.96', () => {
    expect(payoffAtResolution(inv).ifDownUsd).toBeCloseTo(-1.96, 6);
  });

  it('marcação a mercado opcional com os dois preços atuais', () => {
    const payoff = payoffAtResolution(inv, 0.9, 0.1);
    expect(payoff.markToMarketUsd).toBeCloseTo(1.64, 6); // 9 + 0.6 - 7.96
  });
});

describe('decideActions (regras do ciclo)', () => {
  const flat = inventory();

  it('edge bruto 0.04, net 0.03 após fee 0.01: EDGE_BUY_UP executável', () => {
    const decision = decideActions(market(), flat);

    expect(decision.primary.action).toBe('EDGE_BUY_UP');
    expect(decision.primary.execute).toBe(true);
    expect(decision.primary.side).toBe('BUY');
    expect(decision.primary.shares).toBe(20); // ceil(0.03 / 0.02) * sizeStep 10
    expect(decision.primary.edge).toBeCloseTo(0.04, 6);
    expect(decision.primary.netEdge).toBeCloseTo(0.03, 6);
    expect(decision.primary.reason).toContain('EDGE BUY');
    expect(decision.primary.reason).toContain('net +0.03');
  });

  it('edge bruto 0.025 não passa do fee buffer: HOLD', () => {
    const decision = decideActions(
      market({ up: { price: 0.55, fairP: 0.575 }, down: { price: 0.45, fairP: 0.435 } }),
      flat,
    );

    expect(decision.primary.action).toBe('HOLD');
    expect(decision.primary.execute).toBe(false);
    expect(decision.netEdges.up).toBeCloseTo(0.015, 6);
  });

  it('livro vazio/indicativo: HOLD sem preço real', () => {
    const decision = decideActions(market({ bookStatus: 'empty' }), flat);
    expect(decision.primary.action).toBe('HOLD');
    expect(decision.primary.reason).toContain('BOOK EMPTY');
  });

  it('preço null: HOLD mesmo com livro live', () => {
    const decision = decideActions(
      market({ down: { price: null, fairP: 0.46 } }),
      flat,
    );
    expect(decision.primary.action).toBe('HOLD');
    expect(decision.primary.reason).toContain('SEM PREÇO REAL');
  });

  it('10 UP / 6 DOWN e edge DOWN positivo: HEDGE_DOWN é sugestão (não executa)', () => {
    const decision = decideActions(
      market({ up: { price: 0.55, fairP: 0.55 }, down: { price: 0.45, fairP: 0.46 } }),
      inventory({ upShares: 10, downShares: 6 }),
    );

    expect(decision.primary.action).toBe('HEDGE_DOWN');
    expect(decision.primary.execute).toBe(false);
    expect(decision.primary.shares).toBe(2); // alvo 0.8 * 10 = 8; já casado 6
    expect(decision.primary.reason).toContain('sugere cobrir 6/10');
  });

  it('edge do lado comprado abaixo do stop: EDGE_GONE informativo, sem venda', () => {
    const decision = decideActions(
      market({ up: { price: 0.54, fairP: 0.52 }, down: { price: 0.46, fairP: 0.45 } }),
      inventory({ upShares: 10 }),
    );

    expect(decision.primary.action).toBe('EDGE_GONE');
    expect(decision.primary.execute).toBe(false);
    expect(decision.primary.side).toBeNull();
    expect(decision.primary.shares).toBe(0);
    expect(decision.primary.reason).toContain('mantém até settlement');
  });

  it('sinal invertido forte: FLIP_TO_OPPOSITE é sugestão, sem venda automática', () => {
    const decision = decideActions(
      market({ up: { price: 0.6, fairP: 0.55 }, down: { price: 0.4, fairP: 0.47 } }),
      inventory({ upShares: 10 }),
    );

    expect(decision.primary.action).toBe('FLIP_TO_OPPOSITE');
    expect(decision.primary.execute).toBe(false);
    expect(decision.primary.outcome).toBe('DOWN');
    expect(decision.primary.closeOutcome).toBe('UP');
    expect(decision.primary.closeShares).toBe(10);
    expect(decision.primary.netEdge).toBeCloseTo(0.06, 6); // 0.07 - 0.01
  });

  it('edges ~0 nos dois lados (< threshold/2): VOL_HARVEST', () => {
    const decision = decideActions(
      market({ up: { price: 0.5, fairP: 0.503 }, down: { price: 0.5, fairP: 0.496 } }),
      flat,
    );
    expect(decision.primary.action).toBe('VOL_HARVEST');
    expect(decision.primary.execute).toBe(false);
  });

  it('posição sem edge novo: HOLD mantendo até settlement', () => {
    const decision = decideActions(
      market({ up: { price: 0.5, fairP: 0.515 }, down: { price: 0.5, fairP: 0.485 } }),
      inventory({ upShares: 5, downShares: 5 }),
    );
    expect(decision.primary.action).toBe('HOLD');
    expect(decision.primary.reason).toContain('mantida até settlement');
  });

  it('teto de 100 cotas no lado bloqueia nova entrada', () => {
    const decision = decideActions(market(), inventory({ upShares: 100 }));
    expect(decision.primary.action).toBe('HOLD');
    expect(decision.primary.reason).toContain('POSITION CAP');
  });

  it('config default tem feeBuffer 0.01 e threshold 0.02', () => {
    expect(DEFAULT_STRATEGY_CONFIG.feeBuffer).toBe(0.01);
    expect(DEFAULT_STRATEGY_CONFIG.edgeThreshold).toBe(0.02);
  });

  it('sizeForEdge escala por múltiplos do threshold e respeita o teto', () => {
    expect(sizeForEdge(0.02)).toBe(10);
    expect(sizeForEdge(0.04)).toBe(20);
    expect(sizeForEdge(0.5)).toBe(100);
    expect(sizeForEdge(0)).toBe(0);
  });
});

describe('settlementPositions (liquidação no vencimento)', () => {
  const trades = [trade('UP', 'BUY', 10, 0.52), trade('DOWN', 'BUY', 6, 0.46, 1)];
  const at = new Date(T0 + 60 * 60_000);

  it('UP vence: posições sintéticas com $1/$0 e PnL por outcome', () => {
    const positions = settlementPositions(trades, 'UP', at);
    const up = positions.find((p) => p.outcome === 'UP')!;
    const down = positions.find((p) => p.outcome === 'DOWN')!;

    expect(up.shares).toBe(10);
    expect(up.price).toBe(1);
    expect(up.pnlUsd).toBeCloseTo(4.8, 6); // 10 - 5.2
    expect(down.shares).toBe(6);
    expect(down.price).toBe(0);
    expect(down.pnlUsd).toBeCloseTo(-2.76, 6); // 0 - 2.76
    expect(up.pnlUsd + down.pnlUsd).toBeCloseTo(2.04, 6); // = payoff ifUp
    expect(up.holdSeconds).toBeCloseTo(3600, 0);
  });

  it('DOWN vence: espelho do payoff', () => {
    const positions = settlementPositions(trades, 'DOWN', at);
    const up = positions.find((p) => p.outcome === 'UP')!;
    const down = positions.find((p) => p.outcome === 'DOWN')!;

    expect(up.pnlUsd).toBeCloseTo(-5.2, 6);
    expect(down.pnlUsd).toBeCloseTo(3.24, 6); // 6 - 2.76
    expect(up.pnlUsd + down.pnlUsd).toBeCloseTo(-1.96, 6); // = payoff ifDown
  });

  it('após gravar as liquidações, o inventário fica zerado', () => {
    const settlements = settlementPositions(trades, 'UP', at).map((p) =>
      trade(p.outcome, 'SETTLE', p.shares, p.price, 60),
    );
    const inv = computeInventory([...trades, ...settlements]);
    expect(inv.upShares).toBe(0);
    expect(inv.downShares).toBe(0);
    expect(inv.totalCostUsd).toBe(0);
  });

  it('holdSeconds usa FIFO: venda consome o lote mais antigo', () => {
    const fifo = [
      trade('UP', 'BUY', 10, 0.5, 0),
      trade('UP', 'SELL', 4, 0.6, 10),
      trade('UP', 'BUY', 6, 0.55, 20),
    ];
    // restam 6 cotas do lote de t=0 e 6 do lote de t=20 => média t=10
    expect(averageEntryMs(fifo, 'UP')).toBe(T0 + 10 * 60_000);
  });
});
