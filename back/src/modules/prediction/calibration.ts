/**
 * Calibração e auto-ajuste limitado da mesa de previsões (PAPER).
 *
 * Regras puras, sem I/O: recebem as probabilidades registradas nos trades
 * (fairPAtEntry) e o resultado do mercado (resolvedUp) e devolvem o Brier
 * score, as faixas de calibração, o edge realizado/modelado e uma proposta de
 * configuração com passo máximo por parâmetro.
 *
 * O auto-ajuste é deliberadamente conservador:
 * - só age com amostra suficiente (>= minSamples pares liquidados);
 * - move cada parâmetro no máximo um passo por rodada;
 * - nunca sai dos limites fixos de TUNING_LIMITS;
 * - hedgeRatio e os demais campos não-tuning ficam intocados.
 *
 * Cada mudança carrega um motivo legível para a trilha de auditoria
 * (PredictionTuneEvent), que é o que permite revisar o histórico depois.
 *
 * Vocabulário:
 * - par de calibração: (probabilidade estimada de UP, se UP venceu);
 * - gap: média das probabilidades - taxa observada de acerto (positivo = o
 *   modelo superestima; negativo = subestima);
 * - edge realizado: PnL por contrato dos settlements;
 * - edge modelado: (fairP - preço pago) médio ponderado das entradas.
 */

/** Score do palpite honesto (50/50 em mercado binário): referência de corte. */
export const BRIER_BASELINE = 0.25;

/** Faixas de confiança do lado UP (p >= 0.5), para ver superestimação. */
export const CALIBRATION_EDGES: ReadonlyArray<{ from: number; to: number }> = Object.freeze([
  { from: 0.5, to: 0.6 },
  { from: 0.6, to: 0.7 },
  { from: 0.7, to: 0.8 },
  { from: 0.8, to: 0.9 },
  { from: 0.9, to: 1.0 },
]);

/**
 * Limites duros de cada parâmetro ajustável. `step` é o passo máximo por
 * rodada; `min`/`max` nunca são ultrapassados nem por configuração manual.
 */
export const TUNING_LIMITS = Object.freeze({
  edgeThreshold: { min: 0.01, max: 0.06, step: 0.005 },
  maxShares: { min: 30, max: 200, step: 10 },
  sizeStep: { min: 1, max: 20 },
  feeBuffer: { min: 0.01, max: 0.03, step: 0.002 },
});

/**
 * Par de calibração. `pUp` é a probabilidade estimada de UP vencer e
 * `upWon` diz se UP venceu. O serviço normaliza a entrada: fairPAtEntry é a
 * probabilidade do lado comprado, então compra DOWN vira 1 - fairPAtEntry.
 */
export interface ProbabilityPair {
  pUp: number;
  upWon: boolean;
}

export interface CalibrationBucket {
  /** Rótulo da faixa, ex.: "0.6-0.7". */
  label: string;
  from: number;
  to: number;
  /** Pares válidos na faixa. */
  n: number;
  /** Média das probabilidades estimadas; null quando a faixa está vazia. */
  avgP: number | null;
  /** Taxa observada de acerto; null quando a faixa está vazia. */
  winRate: number | null;
}

export interface RealizedEdgeTrade {
  shares: number;
  pricePaid?: number | null;
  pnlUsd?: number | null;
}

export interface ModeledEdgeTrade {
  shares: number;
  fairPAtEntry?: number | null;
  pricePaid?: number | null;
}

/** Métricas de uma rodada de tuning (persistidas no evento de auditoria). */
export interface TuningMetrics {
  /** Pares de calibração válidos (amostra do Brier/gap). */
  n: number;
  brier: number | null;
  gap: number | null;
  /** PnL por contrato nos settlements (USD). */
  realizedEdge: number | null;
  /** Edge (fairP - preço pago) por contrato nas entradas. */
  modeledEdge: number | null;
  /** Taxa de acerto dos trades liquidados (0..1). */
  winRate: number | null;
}

/** Campos de configuração que o auto-ajuste pode tocar. */
export interface TuneableConfig {
  edgeThreshold: number;
  feeBuffer: number;
  maxShares: number;
  sizeStep: number;
  hedgeRatio: number;
}

export interface TuneChange {
  param: string;
  from: number;
  to: number;
  reason: string;
}

export interface TuneOptions {
  minSamples?: number;
}

export interface TuneResult<T extends TuneableConfig = TuneableConfig> {
  config: T;
  changes: TuneChange[];
  /** Motivo quando nenhuma regra disparou (ex.: amostra insuficiente). */
  reason: string | null;
}

const round = (value: number, digits = 4): number => {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};

const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), max);

const finite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

/** Número válido vindo de JSON/Prisma; null/undefined e strings são recusados. */
const num = (value: unknown): number | null => (finite(value) ? value : null);

const signed = (value: number, digits = 4): string =>
  `${value >= 0 ? '+' : ''}${value.toFixed(digits)}`;

/**
 * Brier score médio: (p - y)² por par, com y = 1 quando o lado venceu.
 * Pares com p fora de [0, 1] são ignorados; sem amostra devolve null.
 */
export function brierScore(pairs: ProbabilityPair[]): number | null {
  let sum = 0;
  let n = 0;
  for (const pair of pairs || []) {
    const p = num(pair?.pUp);
    if (p === null || p < 0 || p > 1) continue;
    const y = pair.upWon ? 1 : 0;
    sum += (p - y) ** 2;
    n += 1;
  }
  return n > 0 ? sum / n : null;
}

/**
 * Divide os pares em 5 faixas de probabilidade para enxergar superestimação
 * do lado UP. Pares com p < 0.5 ficam fora: são convicções de DOWN escritas
 * em probabilidade de UP, e as faixas medem confiança de 0.5 para cima.
 */
export function calibrationBuckets(pairs: ProbabilityPair[]): CalibrationBucket[] {
  return CALIBRATION_EDGES.map(({ from, to }) => {
    let n = 0;
    let sumP = 0;
    let wins = 0;
    for (const pair of pairs || []) {
      const p = num(pair?.pUp);
      if (p === null || p < 0.5 || p > 1) continue;
      // Faixas fechadas no início e abertas no fim; a última inclui p = 1.
      const inBucket = p >= from && (p < to || (to === 1 && p === 1));
      if (!inBucket) continue;
      n += 1;
      sumP += p;
      if (pair.upWon) wins += 1;
    }
    return {
      label: `${from.toFixed(1)}-${to.toFixed(1)}`,
      from,
      to,
      n,
      avgP: n > 0 ? sumP / n : null,
      winRate: n > 0 ? wins / n : null,
    };
  });
}

/**
 * Edge realizado por contrato: soma do PnL dos settlements dividida pelas
 * cotas liquidadas. Retorna null sem amostra válida.
 */
export function realizedEdge(trades: RealizedEdgeTrade[]): number | null {
  let pnl = 0;
  let shares = 0;
  for (const trade of trades || []) {
    const qty = num(trade?.shares);
    const result = num(trade?.pnlUsd);
    if (qty === null || qty <= 0 || result === null) continue;
    pnl += result;
    shares += qty;
  }
  return shares > 0 ? pnl / shares : null;
}

/**
 * Edge modelado por contrato: média ponderada por cotas de (fairP - preço
 * pago) nas entradas. É a expectativa que o modelo tinha ao comprar.
 */
export function modeledEdge(trades: ModeledEdgeTrade[]): number | null {
  let weighted = 0;
  let shares = 0;
  for (const trade of trades || []) {
    const qty = num(trade?.shares);
    const fair = num(trade?.fairPAtEntry);
    const paid = num(trade?.pricePaid);
    if (qty === null || qty <= 0) continue;
    if (fair === null || paid === null) continue;
    weighted += qty * (fair - paid);
    shares += qty;
  }
  return shares > 0 ? weighted / shares : null;
}

/**
 * Move um parâmetro com passo máximo e limites. O alvo é calculado a partir
 * do valor atual (nunca "salta" direto para o alvo), de modo que rodadas
 * seguidas convergem devagar. Valores fora da faixa são normalizados.
 */
function stepped(
  current: number,
  delta: number,
  limits: { min: number; max: number; step?: number },
  digits = 4,
): number {
  const step = limits.step ?? Math.abs(delta);
  const target = round(current + delta, digits);
  const bounded = clamp(target, limits.min, limits.max);
  const limited = clamp(bounded, current - step, current + step);
  return round(clamp(limited, limits.min, limits.max), digits);
}

/**
 * Regras de auto-ajuste com amostra mínima e passos limitados.
 *
 * Regras (nada muda quando n < minSamples):
 * - edgeThreshold: edge realizado negativo sobe 0.005 (teto 0.06); edge
 *   realizado acima de 50% do modelado com Brier < 0.25 desce 0.005 (piso 0.01).
 *   O caso negativo tem prioridade quando as duas condições aparecem.
 * - maxShares: winRate > 0.58 com edge realizado > 0 sobe 10 (teto 200);
 *   winRate < 0.45 desce 10 (piso 30).
 * - sizeStep: acompanha maxShares/10 (recalculado após o maxShares).
 * - feeBuffer: Brier > 0.28 sobe 0.002 (teto 0.03); Brier < 0.20 desce 0.002
 *   (piso 0.01).
 * - hedgeRatio e demais campos: inalterados.
 */
export function tuneConfig<T extends TuneableConfig>(
  current: T,
  metrics: TuningMetrics,
  options: TuneOptions = {},
): TuneResult<T> {
  const minSamples = Math.max(1, Math.floor(options.minSamples ?? 20));
  const n = finite(metrics?.n) && metrics.n > 0 ? Math.floor(metrics.n) : 0;
  const config = { ...current } as T;
  const changes: TuneChange[] = [];

  if (n < minSamples) {
    return {
      config,
      changes,
      reason: `amostra insuficiente (${n} < ${minSamples} pares liquidados)`,
    };
  }

  const brier = finite(metrics?.brier) ? metrics.brier : null;
  const realized = finite(metrics?.realizedEdge) ? metrics.realizedEdge : null;
  const modeled = finite(metrics?.modeledEdge) ? metrics.modeledEdge : null;
  const winRate = finite(metrics?.winRate) ? metrics.winRate : null;

  const apply = (param: keyof TuneableConfig & string, next: number, reason: string) => {
    const from = Number(config[param]);
    if (!Number.isFinite(from) || round(from, 4) === round(next, 4)) return;
    (config as Record<string, unknown>)[param] = next;
    changes.push({ param, from, to: next, reason });
  };

  // Invariante: o retorno nunca sai dos limites, mesmo com estado manual
  // corrompido. A normalização também entra na trilha de auditoria.
  const bounds: Array<{
    param: keyof TuneableConfig & string;
    min: number;
    max: number;
    integer: boolean;
  }> = [
    { param: 'edgeThreshold', ...TUNING_LIMITS.edgeThreshold, integer: false },
    { param: 'maxShares', ...TUNING_LIMITS.maxShares, integer: true },
    { param: 'sizeStep', ...TUNING_LIMITS.sizeStep, integer: false },
    { param: 'feeBuffer', ...TUNING_LIMITS.feeBuffer, integer: false },
  ];
  for (const { param, min, max, integer } of bounds) {
    const raw = Number((config as Record<string, unknown>)[param]);
    const valid = Number.isFinite(raw);
    const value = valid ? (integer ? Math.round(raw) : raw) : integer ? Math.round(min) : min;
    const next = round(clamp(value, min, max), integer ? 0 : 4);
    if (!valid || Math.abs(next - value) > 1e-9) {
      (config as Record<string, unknown>)[param] = next;
      changes.push({
        param,
        from: valid ? raw : 0,
        to: next,
        reason: `configuração fora da faixa segura → normalizar ${param} para ${next}`,
      });
    }
  }

  // 1) edgeThreshold — o coração do auto-ajuste.
  const thresholdLimits = TUNING_LIMITS.edgeThreshold;
  if (realized !== null && realized < 0) {
    const next = stepped(
      config.edgeThreshold,
      thresholdLimits.step,
      thresholdLimits,
    );
    apply(
      'edgeThreshold',
      next,
      `edge realizado ${signed(realized)}/contrato abaixo de zero → subir entrada para ${next.toFixed(3)}`,
    );
  } else if (
    realized !== null &&
    modeled !== null &&
    brier !== null &&
    realized > modeled * 0.5 &&
    brier < BRIER_BASELINE
  ) {
    const next = stepped(
      config.edgeThreshold,
      -thresholdLimits.step,
      thresholdLimits,
    );
    apply(
      'edgeThreshold',
      next,
      `edge realizado ${signed(realized)} supera 50% do modelado (${signed(modeled)}) e Brier ${brier.toFixed(3)} < ${BRIER_BASELINE.toFixed(2)} → aliviar entrada para ${next.toFixed(3)}`,
    );
  }

  // 2) maxShares — tamanho cresce só com acerto consistente e edge positivo.
  const sharesLimits = TUNING_LIMITS.maxShares;
  if (winRate !== null && winRate > 0.58 && realized !== null && realized > 0) {
    const next = stepped(config.maxShares, sharesLimits.step, sharesLimits, 0);
    apply(
      'maxShares',
      next,
      `acerto ${(winRate * 100).toFixed(1)}% > 58% com edge realizado ${signed(realized)} → subir teto para ${next} cotas`,
    );
  } else if (winRate !== null && winRate < 0.45) {
    const next = stepped(config.maxShares, -sharesLimits.step, sharesLimits, 0);
    apply(
      'maxShares',
      next,
      `acerto ${(winRate * 100).toFixed(1)}% < 45% → reduzir teto para ${next} cotas`,
    );
  }

  // 3) sizeStep — derivado do maxShares (10 passos por teto).
  const sizeStepLimits = TUNING_LIMITS.sizeStep;
  const derivedStep = round(
    clamp(config.maxShares / 10, sizeStepLimits.min, sizeStepLimits.max),
    2,
  );
  apply(
    'sizeStep',
    derivedStep,
    `sizeStep acompanha maxShares/10 (${config.maxShares} cotas → passo ${derivedStep})`,
  );

  // 4) feeBuffer — colchão maior quando o modelo está descalibrado.
  const feeLimits = TUNING_LIMITS.feeBuffer;
  if (brier !== null && brier > 0.28) {
    const next = stepped(config.feeBuffer, feeLimits.step, feeLimits);
    apply(
      'feeBuffer',
      next,
      `Brier ${brier.toFixed(3)} > 0.28 (modelo descalibrado) → aumentar colchão para ${next.toFixed(3)}`,
    );
  } else if (brier !== null && brier < 0.2) {
    const next = stepped(config.feeBuffer, -feeLimits.step, feeLimits);
    apply(
      'feeBuffer',
      next,
      `Brier ${brier.toFixed(3)} < 0.20 (modelo bem calibrado) → reduzir colchão para ${next.toFixed(3)}`,
    );
  }

  return {
    config,
    changes,
    // hedgeRatio e demais campos seguem intactos por decisão de escopo.
    reason: changes.length ? null : 'nenhum parâmetro fora da faixa-alvo nesta rodada',
  };
}
