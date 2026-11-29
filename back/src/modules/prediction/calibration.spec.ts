import {
  BRIER_BASELINE,
  TUNING_LIMITS,
  brierScore,
  calibrationBuckets,
  modeledEdge,
  realizedEdge,
  tuneConfig,
  type TuningMetrics,
} from './calibration';

/** Configuração de mão, igual aos defaults do desk, com campos extras. */
const current = {
  edgeThreshold: 0.02,
  feeBuffer: 0.01,
  minShares: 10,
  maxShares: 100,
  sizeStep: 10,
  hedgeRatio: 0.8,
  stopEdge: -0.01,
};

/** Métricas neutras: não disparam nenhuma regra de tuning. */
const neutral = (over: Partial<TuningMetrics> = {}): TuningMetrics => ({
  n: 40,
  brier: 0.22,
  gap: 0.01,
  realizedEdge: 0.004,
  modeledEdge: 0.01,
  winRate: 0.52,
  ...over,
});

describe('calibration.brierScore', () => {
  it('média de (p - y)² em dois pares', () => {
    // (0.8 - 1)² = 0.04; (0.3 - 0)² = 0.09 → média 0.065
    const score = brierScore([
      { pUp: 0.8, upWon: true },
      { pUp: 0.3, upWon: false },
    ]);
    expect(score).toBeCloseTo(0.065, 10);
  });

  it('palpite perfeito zera e sem amostra devolve null', () => {
    expect(brierScore([{ pUp: 1, upWon: true }])).toBe(0);
    expect(brierScore([])).toBeNull();
    expect(brierScore([{ pUp: 1.2, upWon: true }])).toBeNull();
  });
});

describe('calibration.calibrationBuckets', () => {
  it('distribui por faixa e expõe média p e taxa de acerto', () => {
    const buckets = calibrationBuckets([
      { pUp: 0.5, upWon: true }, // 0.5-0.6
      { pUp: 0.59, upWon: false }, // 0.5-0.6
      { pUp: 0.6, upWon: true }, // 0.6-0.7 (fronteira vai para a faixa de cima)
      { pUp: 0.9, upWon: true }, // 0.9-1.0
      { pUp: 1, upWon: true }, // 0.9-1.0 inclui 1.0
      { pUp: 0.3, upWon: true }, // fora: par do lado apostado começa em 0.5
    ]);

    expect(buckets).toHaveLength(5);
    expect(buckets.map((bucket) => bucket.label)).toEqual([
      '0.5-0.6',
      '0.6-0.7',
      '0.7-0.8',
      '0.8-0.9',
      '0.9-1.0',
    ]);

    expect(buckets[0].n).toBe(2);
    expect(buckets[0].avgP).toBeCloseTo(0.545, 10);
    expect(buckets[0].winRate).toBeCloseTo(0.5, 10);

    expect(buckets[1].n).toBe(1);
    expect(buckets[1].winRate).toBe(1);

    expect(buckets[2].n).toBe(0);
    expect(buckets[2].avgP).toBeNull();
    expect(buckets[2].winRate).toBeNull();

    expect(buckets[4].n).toBe(2);
    expect(buckets[4].avgP).toBeCloseTo(0.95, 10);
    expect(buckets[4].winRate).toBe(1);
  });
});

describe('calibration.edges', () => {
  it('edge realizado é PnL por contrato liquidado', () => {
    const edge = realizedEdge([
      { shares: 100, pricePaid: 0.6, pnlUsd: -4 },
      { shares: 50, pricePaid: 0.4, pnlUsd: 1 },
      { shares: 0, pnlUsd: 99 }, // ignorado (sem cotas)
    ]);
    expect(edge).toBeCloseTo(-3 / 150, 10);
    expect(realizedEdge([])).toBeNull();
  });

  it('edge modelado é a média ponderada de fairP - preço pago', () => {
    const edge = modeledEdge([
      { shares: 100, fairPAtEntry: 0.7, pricePaid: 0.6 }, // 0.1 * 100
      { shares: 50, fairPAtEntry: 0.4, pricePaid: 0.45 }, // -0.05 * 50
      { shares: 10, fairPAtEntry: null, pricePaid: 0.5 }, // ignorado
    ]);
    expect(edge).toBeCloseTo((0.1 * 100 - 0.05 * 50) / 150, 10);
    expect(modeledEdge([])).toBeNull();
  });
});

describe('calibration.tuneConfig', () => {
  it('com n < minSamples não muda nada e explica o motivo', () => {
    const result = tuneConfig(current, neutral({ n: 19, realizedEdge: -0.5 }));
    expect(result.changes).toEqual([]);
    expect(result.config).toEqual(current);
    expect(result.reason).toContain('amostra insuficiente');
  });

  it('com n = minSamples já permite o ajuste', () => {
    const result = tuneConfig(current, neutral({ n: 20, realizedEdge: -0.01 }));
    expect(result.reason).toBeNull();
    expect(result.changes).toHaveLength(1);
  });

  it('edge realizado negativo sobe o threshold em exatamente 0.005', () => {
    const result = tuneConfig(current, neutral({ realizedEdge: -0.012 }));
    const change = result.changes.find((item) => item.param === 'edgeThreshold');
    expect(change?.from).toBe(0.02);
    expect(change?.to).toBe(0.025);
    expect(change?.reason).toContain('edge realizado');
    expect(result.config.edgeThreshold).toBe(0.025);
  });

  it('respeita o teto de 0.06 no edgeThreshold', () => {
    const result = tuneConfig(
      { ...current, edgeThreshold: 0.058 },
      neutral({ realizedEdge: -0.01 }),
    );
    const change = result.changes.find((item) => item.param === 'edgeThreshold');
    expect(change?.to).toBe(TUNING_LIMITS.edgeThreshold.max);
    expect(change?.to).toBe(0.06);

    // já no teto: nenhuma mudança no parâmetro
    const atCeiling = tuneConfig(
      { ...current, edgeThreshold: 0.06, feeBuffer: 0.012 },
      neutral({ realizedEdge: -0.01, brier: 0.22 }),
    );
    expect(atCeiling.changes.some((item) => item.param === 'edgeThreshold')).toBe(false);
  });

  it('edge forte com Brier bom reduz o threshold, respeitando o piso 0.01', () => {
    const result = tuneConfig(
      { ...current, edgeThreshold: 0.012 },
      neutral({ realizedEdge: 0.006, modeledEdge: 0.01, brier: 0.21 }),
    );
    const change = result.changes.find((item) => item.param === 'edgeThreshold');
    expect(change?.to).toBe(0.01);

    const atFloor = tuneConfig(
      { ...current, edgeThreshold: 0.01 },
      neutral({ realizedEdge: 0.006, modeledEdge: 0.01, brier: 0.21 }),
    );
    expect(atFloor.changes.some((item) => item.param === 'edgeThreshold')).toBe(false);
  });

  it('não reduz o threshold quando o edge não supera 50% do modelado', () => {
    const result = tuneConfig(
      current,
      neutral({ realizedEdge: 0.004, modeledEdge: 0.01, brier: 0.21 }),
    );
    expect(result.config.edgeThreshold).toBe(0.02);
  });

  it('sobe maxShares com acerto alto e edge positivo; sizeStep acompanha', () => {
    const result = tuneConfig(
      current,
      neutral({ winRate: 0.61, realizedEdge: 0.01 }),
    );
    expect(result.config.maxShares).toBe(110);
    expect(result.config.sizeStep).toBe(11);
    expect(result.changes.map((item) => item.param)).toEqual(
      expect.arrayContaining(['maxShares', 'sizeStep']),
    );
  });

  it('respeita teto 200 e piso 30 do maxShares', () => {
    const up = tuneConfig(
      { ...current, maxShares: 195, sizeStep: 19 },
      neutral({ winRate: 0.61, realizedEdge: 0.01 }),
    );
    expect(up.config.maxShares).toBe(200);
    expect(up.config.sizeStep).toBe(20);

    const down = tuneConfig(
      { ...current, maxShares: 35, sizeStep: 3 },
      neutral({ winRate: 0.4, realizedEdge: -0.02 }),
    );
    expect(down.config.maxShares).toBe(30);
    expect(down.config.sizeStep).toBe(3);
  });

  it('feeBuffer sobe com Brier ruim e desce com Brier bom, no passo 0.002', () => {
    const bad = tuneConfig(current, neutral({ brier: 0.3 }));
    expect(bad.config.feeBuffer).toBe(0.012);

    const good = tuneConfig(
      { ...current, feeBuffer: 0.014 },
      neutral({ brier: 0.18 }),
    );
    expect(good.config.feeBuffer).toBe(0.012);

    const badCeiling = tuneConfig(
      { ...current, feeBuffer: 0.029 },
      neutral({ brier: 0.3 }),
    );
    expect(badCeiling.config.feeBuffer).toBe(TUNING_LIMITS.feeBuffer.max);

    const goodFloor = tuneConfig(
      { ...current, feeBuffer: 0.011 },
      neutral({ brier: 0.18 }),
    );
    expect(goodFloor.config.feeBuffer).toBe(TUNING_LIMITS.feeBuffer.min);
  });

  it('mantém hedgeRatio e os campos fora do tuning intactos', () => {
    const result = tuneConfig(current, neutral({ realizedEdge: -0.02, winRate: 0.4 }));
    expect(result.config.hedgeRatio).toBe(current.hedgeRatio);
    expect(result.config.minShares).toBe(current.minShares);
    expect(result.config.stopEdge).toBe(current.stopEdge);
    expect(result.changes.some((item) => item.param === 'hedgeRatio')).toBe(false);
  });

  it('normaliza configuração manual fora dos limites antes de devolver', () => {
    const result = tuneConfig(
      { ...current, edgeThreshold: 0.2, maxShares: 500, sizeStep: 99, feeBuffer: 0.5 },
      neutral(),
    );
    expect(result.config.edgeThreshold).toBe(0.06);
    expect(result.config.maxShares).toBe(200);
    expect(result.config.sizeStep).toBe(20);
    expect(result.config.feeBuffer).toBe(0.03);
    expect(result.changes.every((change) => change.reason.includes('normalizar'))).toBe(true);
  });

  it('usa o baseline de Brier documentado', () => {
    expect(BRIER_BASELINE).toBe(0.25);
  });
});
