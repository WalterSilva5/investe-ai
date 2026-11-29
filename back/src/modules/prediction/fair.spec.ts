import {
  annualVolPctFromVariance,
  annualizedVolPct,
  clampProbability,
  edgeOf,
  fairProbability,
  HAR_PRESET,
  harVariance,
  logGamma,
  normalCdf,
  realizedVariances,
  regularizedIncompleteBeta,
  round4,
  studentTCdf,
  valueUp,
} from './fair';

/** Retornos de 15 barras com |r| = 0,001 (variância de 1e-6 por minuto). */
function flatReturns(returns15: number[] = []): number[] {
  const base = Array.from({ length: 15 }, (_, i) => (i % 2 === 0 ? 0.001 : -0.001));
  return [...base.slice(0, 15 - returns15.length), ...returns15];
}

describe('fair — Student-t', () => {
  it('bate os valores de tabela da T₅', () => {
    expect(studentTCdf(0, 5)).toBeCloseTo(0.5, 12);
    expect(studentTCdf(1, 5)).toBeCloseTo(0.81839, 5);
    // A T₅ exata em 2 é 0,9490303 (o valor de referência 0,9499 é arredondamento).
    expect(studentTCdf(2, 5)).toBeCloseTo(0.94903, 5);
    expect(studentTCdf(-1, 5)).toBeCloseTo(0.18161, 5);
    expect(studentTCdf(-2, 5)).toBeCloseTo(0.05097, 5);
    expect(studentTCdf(0.5, 5)).toBeCloseTo(0.68085, 5);
    expect(studentTCdf(3, 5)).toBeCloseTo(0.98495, 5);
  });

  it('é simétrica, monótona e limitada', () => {
    for (const x of [0.1, 0.7, 1.5, 4, 10]) {
      expect(studentTCdf(x, 5) + studentTCdf(-x, 5)).toBeCloseTo(1, 10);
      expect(studentTCdf(x, 5)).toBeGreaterThan(studentTCdf(x - 0.1, 5));
    }
    expect(studentTCdf(1e6, 5)).toBeCloseTo(1, 10);
    expect(studentTCdf(-1e6, 5)).toBeCloseTo(0, 10);
    expect(studentTCdf(Infinity, 5)).toBe(1);
    expect(studentTCdf(-Infinity, 5)).toBe(0);
  });

  it('converge para a normal quando ν cresce', () => {
    // T₃₀(1,96) ≈ 0,9703 (normal: 0,9750).
    expect(studentTCdf(1.96, 30)).toBeCloseTo(0.97033, 4);
  });
});

describe('fair — beta incompleta e log-gama', () => {
  it('I_x(1,1) = x, I_0,5(a,a) = 0,5 e valores de mão', () => {
    expect(regularizedIncompleteBeta(1, 1, 0.3)).toBeCloseTo(0.3, 10);
    expect(regularizedIncompleteBeta(2, 2, 0.5)).toBeCloseTo(0.5, 10);
    expect(regularizedIncompleteBeta(2, 3, 0.5)).toBeCloseTo(0.6875, 10);
    expect(regularizedIncompleteBeta(2, 3, 0.25)).toBeCloseTo(0.261719, 6);
  });

  it('ln Γ bate Γ(5)=24 e Γ(0,5)=√π', () => {
    expect(logGamma(5)).toBeCloseTo(Math.log(24), 9);
    expect(logGamma(0.5)).toBeCloseTo(0.5 * Math.log(Math.PI), 9);
  });

  it('normalCdf padrão', () => {
    expect(normalCdf(0)).toBeCloseTo(0.5, 10);
    expect(normalCdf(1.96)).toBeCloseTo(0.975, 4);
    expect(normalCdf(-1.96)).toBeCloseTo(0.025, 4);
  });
});

describe('fair — variância realizada (HAR)', () => {
  it('calcula RV₁/RV₅/RV₁₅ por minuto com retornos de 1 min', () => {
    // 10 barras de 0,002 (4e-6) seguidas de 5 de -0,001 (1e-6).
    const returns = [...Array(10).fill(0.002), ...Array(5).fill(-0.001)];
    const rv = realizedVariances(returns);
    expect(rv).not.toBeNull();
    expect(rv!.rv1).toBeCloseTo(1e-6, 15);
    expect(rv!.rv5).toBeCloseTo(1e-6, 15);
    expect(rv!.rv15).toBeCloseTo(3e-6, 15); // (10·4e-6 + 5·1e-6) / 15
  });

  it('normaliza para variância por minuto em barras de 5 min e colapsa RV₁=RV₅', () => {
    const returns = [...Array(10).fill(0.002), ...Array(5).fill(-0.001)];
    const rv = realizedVariances(returns, { barMinutes: 5, collapseShort: true });
    expect(rv).not.toBeNull();
    expect(rv!.rv1).toBeCloseTo(2e-7, 15); // 1e-6 / 5
    expect(rv!.rv5).toBeCloseTo(2e-7, 15);
    expect(rv!.rv15).toBeCloseTo(6e-7, 15); // 3e-6 / 5
  });

  it('exige 15 retornos e nunca devolve zero (piso numérico)', () => {
    expect(realizedVariances(Array(14).fill(0.001))).toBeNull();
    expect(realizedVariances(null)).toBeNull();
    const rv = realizedVariances(Array(15).fill(0));
    expect(rv!.rv1).toBeGreaterThan(0);
    expect(rv!.rv15).toBeGreaterThan(0);
  });

  it('harVariance aplica o preset e escala pelo tempo restante', () => {
    const rv = { rv1: 1e-6, rv5: 1e-6, rv15: 1e-6 };
    // exp(−1) · (1e-6)^0,95 · 5 min = 3,6701e-6
    const variance = harVariance(rv, 300, HAR_PRESET);
    expect(variance).toBeCloseTo(3.6700799271e-6, 12);
    // Dobrar τ dobra a variância.
    expect(harVariance(rv, 600) / harVariance(rv, 300)).toBeCloseTo(2, 10);
    expect(harVariance(rv, 0)).toBe(0);
  });

  it('anualiza a vol a partir dos retornos', () => {
    // |r| = 0,001/min ⇒ √(1e-6 × 525.600) ≈ 72,5% ao ano (amostral ~74,9%).
    const vol = annualizedVolPct(flatReturns());
    expect(vol).not.toBeNull();
    expect(vol!).toBeGreaterThan(70);
    expect(vol!).toBeLessThan(78);
    expect(annualizedVolPct([0.001])).toBeNull();
    // Variância HAR (rv = 1e-6) em 5 min ⇒ ~62,1% ao ano (preset HAR).
    expect(round4(annualVolPctFromVariance(harVariance({ rv1: 1e-6, rv5: 1e-6, rv15: 1e-6 }, 300), 300)!)).toBeCloseTo(
      62.11,
      1,
    );
  });
});

describe('fair — precificação', () => {
  it('spot = strike devolve 50/50 nos dois modelos', () => {
    const har = valueUp({ spot: 100, strike: 100, secondsLeft: 300, returns: flatReturns() });
    expect(har.model).toBe('har');
    expect(har.fairP).toBe(0.5);
    expect(har.zScore).toBe(0);

    const normal = valueUp({ spot: 100, strike: 100, secondsLeft: 300, volAnnualPct: 60 });
    expect(normal.model).toBe('fallback');
    expect(normal.fairP).toBe(0.5);
  });

  it('HAR: valores de mão (vol de 10 bp/min, janela de 5 min)', () => {
    // v_τ = exp(−1 + 0,95·ln 1e-6)·5 min = 3,6701e-6 ⇒ s = 0,1916%
    const base = { secondsLeft: 300, returns: flatReturns() };

    const gap01 = valueUp({ ...base, spot: 1.001, strike: 1 });
    expect(gap01.zScore).toBeCloseTo(-0.5217, 3);
    expect(gap01.fairP).toBeCloseTo(0.6879, 3);

    const gap02 = valueUp({ ...base, spot: 1.002, strike: 1 });
    expect(gap02.fairP).toBeCloseTo(0.8276, 3);

    // 1% de distância em 5 min com 10 bp/min: praticamente resolvido, clamp 0,99.
    expect(valueUp({ ...base, spot: 1.01, strike: 1 }).fairP).toBe(0.99);
    // Lado oposto: espelhado.
    const down = valueUp({ ...base, spot: 0.999, strike: 1 });
    expect(down.fairP).toBeCloseTo(1 - 0.6879, 3);
    // zScore segue a convenção do modelo: (ln(K/S) − μ)/s ⇒ negativo com S > K.
    expect(gap01.zScore).toBeLessThan(0);
  });

  it('HAR: probabilidades complementares e monótonas no spot', () => {
    const p = (spot: number) =>
      fairProbability({ spot, strike: 1, secondsLeft: 300, returns: flatReturns() });
    expect(p(0.998) + p(1.002)).toBeCloseTo(1, 3);
    expect(p(0.995)).toBeLessThan(p(1));
    expect(p(1)).toBeLessThan(p(1.005));
  });

  it('fallback Φ-normal usa a vol anual quando não há candles', () => {
    const base = { strike: 1, secondsLeft: 300, volAnnualPct: 60 };
    expect(valueUp({ ...base, spot: 1 }).fairP).toBe(0.5);
    expect(valueUp({ ...base, spot: 1.001 }).fairP).toBeCloseTo(0.705, 3);
    expect(valueUp({ ...base, spot: 1.002 }).fairP).toBeCloseTo(0.86, 2);
    expect(valueUp({ ...base, spot: 1.01 }).fairP).toBe(0.99);
    expect(valueUp({ ...base, spot: 0.999 }).fairP).toBeCloseTo(0.2946, 3);
  });

  it('sem tempo restante vira determinístico e sem candle cai no fallback', () => {
    const expired = valueUp({ spot: 1.01, strike: 1, secondsLeft: 0, returns: flatReturns() });
    expect(expired.fairP).toBe(0.99);
    expect(valueUp({ spot: 0.99, strike: 1, secondsLeft: 0, returns: flatReturns() }).fairP).toBe(
      0.01,
    );

    const noCandles = valueUp({ spot: 1.001, strike: 1, secondsLeft: 300, returns: [0.001] });
    expect(noCandles.model).toBe('fallback');
    expect(noCandles.annualVolPct).toBe(60);
  });

  it('sem spot/strike válidos devolve 50/50 honesto', () => {
    const value = valueUp({ spot: 0, strike: 0, secondsLeft: 300, returns: flatReturns() });
    expect(value.fairP).toBe(0.5);
    expect(value.zScore).toBe(0);
  });

  it('clamp e edge puro (sem fee buffer)', () => {
    expect(clampProbability(1.7)).toBe(0.99);
    expect(clampProbability(-3)).toBe(0.01);
    expect(clampProbability(Number.NaN)).toBe(0.5);
    // Livro 0,92 vs fair 0,94 ⇒ edge +0,02.
    expect(edgeOf(0.94, 0.92)).toBe(0.02);
    expect(edgeOf(0.94, 0.92 - 0.005)).toBe(0.025); // sem buffer de taxa embutido
    expect(edgeOf(0.4, null)).toBe(0);
  });
});
