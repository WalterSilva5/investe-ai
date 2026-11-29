/**
 * Precificação de mercados binários "Up or Down" (cripto, Polymarket).
 *
 * Modelo (Quant Volatility Stack):
 *
 * 1. HAR de variância realizada em retornos de 1 minuto:
 *      ln(v_τ) = β₀ + β₁·ln(RV₁) + β₅·ln(RV₅) + β₁₅·ln(RV₁₅)
 *    RV_k = média dos retornos de 1 minuto ao quadrado das últimas k barras,
 *    já normalizada para variância POR MINUTO (soma dos quadrados / k / minutos
 *    por barra). A variância do retorno log no tempo restante é
 *      v_τ = exp(β₀ + Σβᵢ·ln RVᵢ) · τ_min
 *    (τ_min = segundos restantes / 60) — a exponencial está na escala
 *    "por minuto", então multiplicar pelo número de minutos dá a variância
 *    total do período restante. Os coeficientes são um preset de literatura
 *    HAR (β₀=−1,0; β₁=0,45; β₅=0,30; β₁₅=0,20), NÃO um ajuste in-sample
 *    feito por este sistema.
 *
 * 2. Avaliação Student-t com ν = 5 (caudas gordas) e sem drift (μ_τ = 0):
 *      p_Up = 1 − T_ν( (ln(K/S) − μ_τ) / s_τ ),  s_τ = √v_τ
 *    p_Down = 1 − p_Up. Clamp final em [0,01, 0,99].
 *
 * 3. Fallback quando não há candles suficientes: Φ-normal com volatilidade
 *    anual em % (modelo 'fallback', sinalizado no MarketRow).
 *
 * Tudo aqui é função pura — o serviço cuida de rede e cache.
 */

/** Minutos em um ano civil (365 dias × 24 h × 60 min). */
export const MINUTES_PER_YEAR = 365 * 24 * 60;
/** Segundos em um ano civil (365 dias × 24 h × 60 min × 60 s). */
export const SECONDS_PER_YEAR = MINUTES_PER_YEAR * 60;

export interface HarParams {
  b0: number;
  b1: number;
  b5: number;
  b15: number;
}

/** Preset HAR de literatura (não é fit in-sample deste sistema). */
export const HAR_PRESET: HarParams = { b0: -1, b1: 0.45, b5: 0.3, b15: 0.2 };

/** Graus de liberdade da Student-t (caudas gordas). */
export const HAR_NU = 5;

/** Probabilidade mínima/máxima (evita 0 e 1 em mercados binários). */
export const PROBABILITY_FLOOR = 0.01;
export const PROBABILITY_CAP = 0.99;

/** Limite do z-score para manter o JSON finito. */
const Z_LIMIT = 99;

/** Piso da variância realizada (evita ln(0) em barras sem movimento). */
const RV_FLOOR = 1e-12;

export type ValuationModel = 'har' | 'fallback';

export interface RealizedVariances {
  rv1: number;
  rv5: number;
  rv15: number;
}

export interface ValuationInput {
  /** Preço atual do ativo (USD). */
  spot: number;
  /** Preço de referência do início da janela (strike do mercado). */
  strike: number;
  secondsLeft: number;
  /** Retornos log em ordem cronológica (mais antigo → mais recente). */
  returns?: number[] | null;
  /** Granularidade dos retornos em minutos (1 no Binance, 5 no fallback CoinGecko). */
  barMinutes?: number;
  /** Volatilidade anual em % usada no fallback Φ-normal. */
  volAnnualPct?: number | null;
  har?: HarParams;
  nu?: number;
}

export interface Valuation {
  /** P(Up) em [0,01, 0,99]. */
  fairP: number;
  /** (ln(K/S) − μ_τ) / s_τ — negativo quando o spot está acima do strike. */
  zScore: number;
  model: ValuationModel;
  /** Desvio-padrão do retorno log no tempo restante. */
  sigma: number | null;
  /** Variância do retorno log no tempo restante. */
  variance: number | null;
  /** Volatilidade anualizada implícita (%). */
  annualVolPct: number | null;
  /** Componentes de variância realizada (quando o modelo HAR roda). */
  rv: RealizedVariances | null;
}

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}

export function clampProbability(value: number): number {
  if (!Number.isFinite(value)) return 0.5;
  return Math.min(PROBABILITY_CAP, Math.max(PROBABILITY_FLOOR, value));
}

const LANCZOS_COEFFICIENTS = [
  676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
  12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
];

/** ln Γ(z) — aproximação de Lanczos (erro relativo ~1e-15 para z > 0). */
export function logGamma(z: number): number {
  if (z < 0.5) {
    // Reflexão: Γ(z)Γ(1−z) = π / sin(πz).
    return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
  }
  const zz = z - 1;
  let series = 0.99999999999980993;
  for (let i = 0; i < LANCZOS_COEFFICIENTS.length; i += 1) {
    series += LANCZOS_COEFFICIENTS[i] / (zz + i + 1);
  }
  const t = zz + LANCZOS_COEFFICIENTS.length - 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (zz + 0.5) * Math.log(t) - t + Math.log(series);
}

/**
 * Função beta incompleta regularizada I_x(a,b) pela fração continuada de
 * Lentz (Numerical Recipes, betacf). Base da CDF da Student-t.
 */
export function regularizedIncompleteBeta(a: number, b: number, x: number): number {
  if (!Number.isFinite(x)) return x > 0 ? 1 : 0;
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  if (!(a > 0) || !(b > 0)) return 0;

  const front = Math.exp(
    logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x),
  );
  if (x < (a + 1) / (a + b + 2)) {
    return (front * betaContinuedFraction(a, b, x)) / a;
  }
  return 1 - (front * betaContinuedFraction(b, a, 1 - x)) / b;
}

function betaContinuedFraction(a: number, b: number, x: number): number {
  const MAX_ITERATIONS = 300;
  const EPSILON = 3e-14;
  const TINY = 1e-300;

  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < TINY) d = TINY;
  d = 1 / d;
  let h = d;

  for (let m = 1; m <= MAX_ITERATIONS; m += 1) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < TINY) d = TINY;
    c = 1 + aa / c;
    if (Math.abs(c) < TINY) c = TINY;
    d = 1 / d;
    h *= d * c;

    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < TINY) d = TINY;
    c = 1 + aa / c;
    if (Math.abs(c) < TINY) c = TINY;
    d = 1 / d;
    const delta = d * c;
    h *= delta;
    if (Math.abs(delta - 1) < EPSILON) break;
  }
  return h;
}

/**
 * CDF da Student-t: F_t(x; ν) = P(T ≤ x).
 * Para x > 0: 1 − 0,5·I_{ν/(ν+x²)}(ν/2, 1/2); para x < 0: 0,5·I_{...}.
 */
export function studentTCdf(x: number, nu: number = HAR_NU): number {
  if (Number.isNaN(x)) return 0.5;
  if (!Number.isFinite(x)) return x > 0 ? 1 : 0;
  if (x === 0) return 0.5;
  const degrees = Number.isFinite(nu) && nu > 0 ? nu : HAR_NU;
  const z = degrees / (degrees + x * x);
  const tail = 0.5 * regularizedIncompleteBeta(degrees / 2, 0.5, z);
  return x > 0 ? 1 - tail : tail;
}

/** CDF da normal padrão (usada só no fallback Φ-normal). */
export function normalCdf(x: number): number {
  if (!Number.isFinite(x)) return x > 0 ? 1 : 0;
  if (x === 0) return 0.5;
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * ax);
  const poly =
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t +
      0.254829592) *
    t;
  const erf = sign * (1 - poly * Math.exp(-ax * ax));
  return 0.5 * (1 + erf);
}

/**
 * Variâncias realizadas por minuto a partir de retornos log.
 *
 * RV_k = (Σ_{i=últimas k} r_i² / k) / barMinutes.
 * Com barras de 1 min (Binance) o divisor é 1; com barras de 5 min
 * (fallback CoinGecko) dividir por 5 mantém a escala por minuto.
 *
 * `collapseShort` reproduz a convenção do fallback de 5 min, em que RV₁ = RV₅
 * (não há resolução de 1 minuto na fonte).
 */
export function realizedVariances(
  returns: number[] | null | undefined,
  options: { barMinutes?: number; collapseShort?: boolean } = {},
): RealizedVariances | null {
  if (!returns) return null;
  const usable = returns.filter((value) => Number.isFinite(value));
  if (usable.length < 15) return null;

  const barMinutes =
    Number.isFinite(options.barMinutes) && (options.barMinutes as number) > 0
      ? (options.barMinutes as number)
      : 1;
  const tail = usable.slice(-15);

  const perMinuteVariance = (window: number): number => {
    const slice = tail.slice(-window);
    const sumSquares = slice.reduce((acc, value) => acc + value * value, 0);
    return sumSquares / slice.length / barMinutes;
  };

  const rv15 = Math.max(perMinuteVariance(15), RV_FLOOR);
  const rv5 = Math.max(perMinuteVariance(5), RV_FLOOR);
  const rv1 = Math.max(options.collapseShort ? rv5 : perMinuteVariance(1), RV_FLOOR);

  return { rv1, rv5, rv15 };
}

/**
 * Variância total do retorno log no tempo restante:
 *   v_τ = exp(β₀ + β₁·ln RV₁ + β₅·ln RV₅ + β₁₅·ln RV₁₅) · (τ_segundos / 60)
 */
export function harVariance(
  rv: RealizedVariances,
  secondsLeft: number,
  har: HarParams = HAR_PRESET,
): number {
  const minutes = Math.max(Number.isFinite(secondsLeft) ? secondsLeft : 0, 0) / 60;
  if (minutes <= 0) return 0;
  const fitted =
    har.b0 +
    har.b1 * Math.log(rv.rv1) +
    har.b5 * Math.log(rv.rv5) +
    har.b15 * Math.log(rv.rv15);
  return Math.exp(fitted) * minutes;
}

/** Volatilidade anualizada (%) a partir da variância por minuto. */
export function annualizedVolPct(
  returns: number[] | null | undefined,
  barMinutes = 1,
): number | null {
  if (!returns) return null;
  const usable = returns.filter((value) => Number.isFinite(value));
  if (usable.length < 2) return null;
  const minutes = Number.isFinite(barMinutes) && barMinutes > 0 ? barMinutes : 1;
  const mean = usable.reduce((acc, value) => acc + value, 0) / usable.length;
  const variance =
    usable.reduce((acc, value) => acc + (value - mean) * (value - mean), 0) /
    (usable.length - 1);
  const perMinute = variance / minutes;
  if (!(perMinute > 0)) return 0;
  return Math.sqrt(perMinute * MINUTES_PER_YEAR) * 100;
}

/** Volatilidade anualizada (%) implícita em uma variância total para τ. */
export function annualVolPctFromVariance(variance: number, secondsLeft: number): number | null {
  if (!(variance > 0) || !(secondsLeft > 0)) return null;
  const perMinute = variance / (secondsLeft / 60);
  return Math.sqrt(perMinute * MINUTES_PER_YEAR) * 100;
}

function boundedZ(distance: number, sigma: number): number {
  if (sigma > 0) return distance / sigma;
  if (distance === 0) return 0;
  return distance < 0 ? -Z_LIMIT : Z_LIMIT;
}

/**
 * Avaliação completa de P(Up): HAR + Student-t quando há candles suficientes;
 * Φ-normal com vol anual no fallback.
 */
export function valueUp(input: ValuationInput): Valuation {
  const spot = Number(input.spot);
  const strike = Number(input.strike);
  const secondsLeft = Number.isFinite(input.secondsLeft) ? Math.max(input.secondsLeft, 0) : 0;
  const nu = Number.isFinite(input.nu) && (input.nu as number) > 1 ? (input.nu as number) : HAR_NU;
  const barMinutes =
    Number.isFinite(input.barMinutes) && (input.barMinutes as number) > 0
      ? (input.barMinutes as number)
      : 1;
  const fallbackVol =
    Number.isFinite(input.volAnnualPct) && (input.volAnnualPct as number) > 0
      ? (input.volAnnualPct as number)
      : 60;
  const rv = realizedVariances(input.returns, { barMinutes });

  // Sem spot/strike válidos não há o que precificar: 50/50 honesto.
  if (!(spot > 0) || !(strike > 0)) {
    return {
      fairP: 0.5,
      zScore: 0,
      model: rv ? 'har' : 'fallback',
      sigma: null,
      variance: null,
      annualVolPct: rv ? null : round2(fallbackVol),
      rv,
    };
  }

  // μ_τ = 0: sem drift no horizonte de minutos; distância = ln(K/S).
  const distance = Math.log(strike / spot);

  if (rv) {
    const variance = harVariance(rv, secondsLeft, input.har ?? HAR_PRESET);
    const sigma = Math.sqrt(variance);
    const z = boundedZ(distance, sigma);
    const fairP = clampProbability(1 - studentTCdf(z, nu));
    return {
      fairP: round4(fairP),
      zScore: round4(z),
      model: 'har',
      sigma,
      variance,
      annualVolPct: round2(annualVolPctFromVariance(variance, secondsLeft) ?? fallbackVol),
      rv,
    };
  }

  const tau = secondsLeft / SECONDS_PER_YEAR;
  const sigma = (fallbackVol / 100) * Math.sqrt(tau);
  const z = boundedZ(distance, sigma);
  const fairP = clampProbability(1 - normalCdf(z));
  return {
    fairP: round4(fairP),
    zScore: round4(z),
    model: 'fallback',
    sigma,
    variance: tau > 0 ? (fallbackVol / 100) ** 2 * tau : 0,
    annualVolPct: round2(fallbackVol),
    rv: null,
  };
}

/** Atalho para consumidores que só querem a probabilidade. */
export function fairProbability(input: ValuationInput): number {
  return valueUp(input).fairP;
}

/**
 * Edge puro em unidades de probabilidade: fairP − preço executável.
 * Sem buffer de taxa — o desk aplica fees/spread conforme a estratégia.
 * Preço ausente (livro vazio e sem indicativo) devolve 0.
 */
export function edgeOf(fairP: number, price: number | null | undefined): number {
  if (price == null || !Number.isFinite(price)) return 0;
  return round4(fairP - price);
}
