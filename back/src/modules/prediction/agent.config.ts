import type { RecentMetrics } from './agent.ledger';
import type { StrategyConfig } from './strategy';
import {
  AGENT_ASSETS,
  AGENT_WINDOWS,
  AgentAsset,
  AgentConfig,
  AgentKind,
  AgentPreset,
  AgentReadiness,
  AgentReadinessCheck,
  AgentWindow,
} from './agent.types';

export const AGENT_INITIAL_BANKROLL = 1000;

export const DEFAULT_AGENT_CONFIG: AgentConfig = {
  edgeThreshold: 0.02,
  feeBuffer: 0.01,
  maxEdge: 0.06,
  probShrink: 0.8,
  upEdgePenalty: 0,
  downEdgePenalty: 0,
  minShares: 10,
  maxShares: 100,
  riskPct: 2,
  assets: [...AGENT_ASSETS],
  windows: [...AGENT_WINDOWS],
  minElapsedSec: 0,
  minPrice: 0.1,
  maxPrice: 0.9,
  maxTradesPerWindow: 1,
  contrarian: false,
  minConfidence: 0.6,
  providerId: 'opencode',
  temperature: 0.2,
  maxDecisionTokens: 6000,
};

const QUANT_PROMPTS: Record<string, string> = {
  'edge-hunter':
    'Compra o lado cujo fair value (HAR + Student-t) supera o preço por margem líquida acima de 2¢. ' +
    'Entra cedo, segura até a liquidação e não persegue preço fora da faixa 10–90¢.',
  conservative:
    'Só entra quando o edge líquido é grande (≥4¢) e o preço está entre 15–85¢. ' +
    'Prefere perder oportunidades a pagar caro; posição menor e poucos ativos.',
  aggressive:
    'Aceita edge menor (1,5¢), aumenta o tamanho e pode entrar mais de uma vez por janela. ' +
    'Maior risco por trade, teto de 200 cotas e faixa de preço ampla.',
  contrarian:
    'Aposta na reversão: compra o lado que o mercado está carregando (edge negativo), ' +
    'quando o desvio é grande. Segura até a liquidação e aceita win rate menor.',
  'late-window':
    'Espera a janela amadurecer (≥120s) para entrar com o mercado mais informativo; ' +
    'só 5m, faixa 15–85¢, edge ≥2¢ e posição moderada.',
  'price-band':
    'Concentra entradas na faixa 30–70¢, onde o payoff é mais simétrico; ' +
    'edge ≥2¢, uma entrada por janela e risco moderado.',
};

const LLM_PROMPTS: Record<string, string> = {
  'macro-skeptic':
    'Você é um analista cético de manchetes e de narrativas de mídia. ' +
    'Trate notícias e opiniões como alegações de parte interessada; use apenas os números do mercado ' +
    '(spot, strike, fair value, preço, edge, tempo restante e livro). ' +
    'Prefira HOLD quando a assimetria não for clara. Seu objetivo é sobreviver e calibrar, não acertar toda janela.',
  'momentum-scout':
    'Você é um caçador de momentum de curtíssimo prazo. ' +
    'Compare spot com strike e o preço do outcome com o fair value; quando o mercado ainda não precificou ' +
    'um movimento claro, compre o lado favorecido. Aceite mais risco, mas nunca compre acima de 95¢. ' +
    'Se o sinal estiver confuso, HOLD.',
  'contrarian-analyst':
    'Você é um analista contrário: o mercado de 5/15 minutos exagera reações. ' +
    'Quando o preço de um lado estiver muito acima do fair value e o outro lado estiver barato, ' +
    'considere comprar o lado barato. Evite comprar o lado que já está em 1¢ ou 99¢. ' +
    'Explique em uma frase por que achar que o mercado errou.',
};

function cfg(overrides: Partial<AgentConfig>): AgentConfig {
  return normalizeConfig('quant', { ...DEFAULT_AGENT_CONFIG, ...overrides });
}

export const AGENT_PRESETS: AgentPreset[] = [
  {
    id: 'edge-hunter',
    name: 'Edge Hunter',
    kind: 'quant',
    prompt: QUANT_PROMPTS['edge-hunter'],
    config: cfg({}),
  },
  {
    id: 'conservative',
    name: 'Conservador',
    kind: 'quant',
    prompt: QUANT_PROMPTS.conservative,
    config: cfg({
      edgeThreshold: 0.04,
      feeBuffer: 0.015,
      maxShares: 50,
      riskPct: 1,
      assets: ['BTC', 'ETH'],
      minPrice: 0.15,
      maxPrice: 0.85,
    }),
  },
  {
    id: 'aggressive',
    name: 'Agressivo',
    kind: 'quant',
    prompt: QUANT_PROMPTS.aggressive,
    config: cfg({
      edgeThreshold: 0.015,
      feeBuffer: 0.008,
      maxShares: 200,
      riskPct: 4,
      maxTradesPerWindow: 2,
      minPrice: 0.05,
      maxPrice: 0.95,
    }),
  },
  {
    id: 'contrarian',
    name: 'Contrário',
    kind: 'quant',
    prompt: QUANT_PROMPTS.contrarian,
    config: cfg({
      edgeThreshold: 0.025,
      maxShares: 80,
      riskPct: 2,
      contrarian: true,
      probShrink: 1,
      maxEdge: 0.2,
    }),
  },
  {
    id: 'late-window',
    name: 'Janela Madura',
    kind: 'quant',
    prompt: QUANT_PROMPTS['late-window'],
    config: cfg({
      windows: ['5m'],
      minElapsedSec: 120,
      minPrice: 0.15,
      maxPrice: 0.85,
      maxShares: 80,
    }),
  },
  {
    id: 'price-band',
    name: 'Faixa Simétrica',
    kind: 'quant',
    prompt: QUANT_PROMPTS['price-band'],
    config: cfg({
      minPrice: 0.3,
      maxPrice: 0.7,
      maxShares: 100,
    }),
  },
  {
    id: 'calibrated',
    name: 'Calibrado',
    kind: 'quant',
    prompt:
      'Só entra quando o edge é modesto e crível (0,02–0,05), com o fair value encolhido ' +
      'em direção ao preço do mercado para reduzir overconfidence. Prefere ETH/SOL, ' +
      'faixa 55–80¢ e posição pequena.',
    config: cfg({
      edgeThreshold: 0.01,
      maxEdge: 0.06,
      probShrink: 0.55,
      minPrice: 0.55,
      maxPrice: 0.8,
      assets: ['ETH', 'SOL'],
      windows: ['5m'],
      riskPct: 1,
      maxShares: 60,
      maxTradesPerWindow: 1,
    }),
  },
  {
    id: 'macro-skeptic',
    name: 'Cético de Mídia',
    kind: 'llm',
    prompt: LLM_PROMPTS['macro-skeptic'],
    config: normalizeConfig('llm', {
      ...DEFAULT_AGENT_CONFIG,
      edgeThreshold: 0.015,
      feeBuffer: 0.01,
      maxShares: 60,
      riskPct: 1.5,
      assets: ['BTC', 'ETH'],
      minConfidence: 0.65,
      temperature: 0.15,
    }),
  },
  {
    id: 'momentum-scout',
    name: 'Momentum Scout',
    kind: 'llm',
    prompt: LLM_PROMPTS['momentum-scout'],
    config: normalizeConfig('llm', {
      ...DEFAULT_AGENT_CONFIG,
      edgeThreshold: 0.01,
      feeBuffer: 0.008,
      maxShares: 120,
      riskPct: 3,
      windows: ['5m'],
      minConfidence: 0.55,
      temperature: 0.25,
    }),
  },
  {
    id: 'contrarian-analyst',
    name: 'Analista Contrário',
    kind: 'llm',
    prompt: LLM_PROMPTS['contrarian-analyst'],
    config: normalizeConfig('llm', {
      ...DEFAULT_AGENT_CONFIG,
      edgeThreshold: 0.01,
      feeBuffer: 0.01,
      maxShares: 80,
      riskPct: 2,
      assets: ['BTC', 'ETH'],
      windows: ['5m', '15m'],
      minConfidence: 0.6,
      temperature: 0.3,
    }),
  },
];

export function presetById(id: string): AgentPreset | undefined {
  return AGENT_PRESETS.find((preset) => preset.id === id);
}

export function normalizeConfig(kind: AgentKind, input: Partial<AgentConfig> = {}): AgentConfig {
  const base: AgentConfig = { ...DEFAULT_AGENT_CONFIG, ...input };
  const assets = uniqueAssets(base.assets);
  const windows = uniqueWindows(base.windows);
  const minPrice = clamp(finite(base.minPrice, 0.1), 0.01, 0.7);
  const maxPrice = clamp(finite(base.maxPrice, 0.9), Math.max(0.55, minPrice + 0.1), 0.99);
  const maxShares = Math.round(clamp(finite(base.maxShares, 100), 10, 500));
  const minShares = Math.round(clamp(finite(base.minShares, 10), 1, maxShares));
  const edgeThreshold = clamp(finite(base.edgeThreshold, 0.02), 0.005, 0.2);
  const maxEdge = clamp(
    finite(base.maxEdge, 0.06),
    edgeThreshold + 0.005,
    0.5,
  );

  return {
    edgeThreshold,
    feeBuffer: clamp(finite(base.feeBuffer, 0.01), 0.001, 0.05),
    maxEdge,
    probShrink: clamp(finite(base.probShrink, 0.8), 0.1, 1),
    upEdgePenalty: clamp(finite(base.upEdgePenalty, 0), 0, 0.1),
    downEdgePenalty: clamp(finite(base.downEdgePenalty, 0), 0, 0.1),
    minShares,
    maxShares,
    riskPct: clamp(finite(base.riskPct, 2), 0.25, 10),
    assets: assets.length ? assets : [...AGENT_ASSETS],
    windows: windows.length ? windows : [...AGENT_WINDOWS],
    minElapsedSec: Math.round(clamp(finite(base.minElapsedSec, 0), 0, 840)),
    minPrice,
    maxPrice,
    maxTradesPerWindow: Math.round(clamp(finite(base.maxTradesPerWindow, 1), 1, 5)),
    contrarian: Boolean(base.contrarian),
    minConfidence: clamp(finite(base.minConfidence, 0.6), 0, 1),
    providerId: base.providerId || 'opencode',
    model: base.model || undefined,
    temperature: clamp(finite(base.temperature, 0.2), 0, 1),
    maxDecisionTokens: Math.round(clamp(finite(base.maxDecisionTokens, 6000), 500, 12000)),
  };
}

export function configToStrategyConfig(config: AgentConfig): StrategyConfig {
  return {
    edgeThreshold: config.edgeThreshold,
    feeBuffer: config.feeBuffer,
    minShares: config.minShares,
    maxShares: config.maxShares,
    sizeStep: Math.max(1, Math.round(config.maxShares / 10)),
    hedgeRatio: 0.8,
    stopEdge: -0.01,
  };
}

/** Muta uma config vencedora com passos pequenos e limites rígidos. */
export function mutateConfig(
  config: AgentConfig,
  rng: () => number = Math.random,
  kind: AgentKind = 'quant',
): AgentConfig {
  const next: AgentConfig = {
    ...config,
    assets: [...config.assets],
    windows: [...config.windows],
  };
  const roll = Math.floor(rng() * 8);
  const direction = rng() < 0.5 ? -1 : 1;

  if (roll === 0) next.edgeThreshold += direction * 0.005;
  else if (roll === 1) next.feeBuffer += direction * 0.002;
  else if (roll === 2) next.maxShares += direction * 10;
  else if (roll === 3) next.riskPct += direction * 0.5;
  else if (roll === 4) next.minElapsedSec += direction * 30;
  else if (roll === 5) {
    const shift = direction * 0.05;
    next.minPrice += shift;
    next.maxPrice += shift;
  } else if (roll === 6) next.contrarian = !next.contrarian;
  else {
    // Rotaciona o universo: troca um ativo/janela por outro do catálogo.
    if (rng() < 0.5 && next.assets.length > 1) {
      const from = Math.floor(rng() * next.assets.length);
      const candidates = AGENT_ASSETS.filter((asset) => !next.assets.includes(asset));
      if (candidates.length) next.assets[from] = candidates[Math.floor(rng() * candidates.length)];
    } else {
      next.windows = next.windows.includes('5m') && next.windows.length === 1 ? ['15m'] : ['5m'];
    }
  }

  return normalizeConfig(kind, next);
}

export function buildPromptLesson(
  prompt: string,
  input: {
    generation: number;
    brier: number | null;
    roiPct: number;
    worstBucket?: { label: string; brier: number; count: number } | null;
  },
): string {
  const brier = input.brier == null ? 'sem Brier' : input.brier.toFixed(3);
  const bucket = input.worstBucket
    ? ` O pior bucket de calibração foi ${input.worstBucket.label} ` +
      `(Brier ${input.worstBucket.brier.toFixed(3)}, ${input.worstBucket.count} trades).`
    : '';
  const lesson =
    `\n\nAprendizado da geração ${input.generation}: seu Brier foi ${brier} ` +
    `e o ROI ${input.roiPct.toFixed(2)}%.${bucket} ` +
    'Use isso para ser mais seletivo: reduza o tamanho quando a confiança for baixa e ' +
    'prefira HOLD quando o preço já tiver andado demais.';
  return (prompt + lesson).slice(0, 4000);
}

export function scoreAgent(input: {
  roiPct: number;
  drawdownPct: number;
  brier: number | null;
  settled: number;
  winRatePct: number;
}): number {
  const sample = Math.min(1, Math.max(0, input.settled) / 50);
  const brierPenalty = input.brier == null ? 3 : Math.max(0, input.brier - 0.25) * 100;
  const raw =
    input.roiPct -
    input.drawdownPct * 0.5 -
    brierPenalty +
    sample * 2 +
    (input.winRatePct - 50) * 0.05;
  return round(raw, 3);
}

/**
 * Score robusto do torneio: usa o holdout recente e o limite inferior de
 * Wilson, não apenas o ROI lifetime. Evita promover um agente por 2–3 trades
 * sortudos ou por resultados de uma estratégia que já mudou.
 */
export function fitnessScore(input: {
  recent: RecentMetrics;
  lifetimeRoiPct: number;
  lifetimeBrier: number | null;
}): number {
  const r = input.recent;
  if (!r.settled) return -4;
  const roi = r.settled >= 5 ? r.roiPct : input.lifetimeRoiPct;
  const brier = r.brier ?? input.lifetimeBrier;
  const drawdown = r.settled >= 5 ? r.drawdownPct : 0;
  const sample = Math.min(1, r.settled / 30);
  const brierPenalty = brier == null ? 3 : Math.max(0, brier - 0.25) * 100;
  const raw =
    roi * 0.6 +
    (r.wilsonLowerPct - 50) * 0.3 -
    drawdown * 0.5 -
    brierPenalty +
    sample * 2;
  return round(raw, 3);
}

export function isPromisingAgent(input: {
  settled: number;
  roiPct: number;
  brier: number | null;
  drawdownPct: number;
  winRatePct: number;
  recent?: RecentMetrics;
}): boolean {
  const r = input.recent;
  const settled = r?.settled ?? input.settled;
  const roi = r?.roiPct ?? input.roiPct;
  const brier = r?.brier ?? input.brier;
  const drawdown = r?.drawdownPct ?? input.drawdownPct;
  const winRate = r?.winRatePct ?? input.winRatePct;
  return (
    settled >= 15 &&
    roi > 0 &&
    brier != null &&
    brier <= 0.25 &&
    drawdown <= 20 &&
    winRate >= 52
  );
}

export function buildReadiness(input: {
  settled: number;
  roiPct: number;
  brier: number | null;
  drawdownPct: number;
  winRatePct: number;
  recent?: RecentMetrics;
}): AgentReadiness {
  const checks: AgentReadinessCheck[] = [
    {
      key: 'sample',
      label: 'Amostra',
      ok: input.settled >= 50,
      value: `${input.settled} liquidadas`,
      target: '≥ 50',
    },
    {
      key: 'roi',
      label: 'ROI',
      ok: input.roiPct > 0,
      value: `${input.roiPct.toFixed(2)}%`,
      target: '> 0%',
    },
    {
      key: 'brier',
      label: 'Brier',
      ok: input.brier != null && input.brier <= 0.25,
      value: input.brier == null ? '—' : input.brier.toFixed(3),
      target: '≤ 0,250',
    },
    {
      key: 'drawdown',
      label: 'Drawdown',
      ok: input.drawdownPct <= 20,
      value: `${input.drawdownPct.toFixed(2)}%`,
      target: '≤ 20%',
    },
    {
      key: 'winrate',
      label: 'Win rate',
      ok: input.winRatePct >= 52,
      value: input.settled ? `${input.winRatePct.toFixed(1)}%` : '—',
      target: '≥ 52%',
    },
    {
      key: 'recent',
      label: 'Recente',
      ok:
        !input.recent ||
        (input.recent.settled >= 15 &&
          input.recent.roiPct > 0 &&
          input.recent.brier != null &&
          input.recent.brier <= 0.25 &&
          input.recent.drawdownPct <= 20 &&
          input.recent.winRatePct >= 52),
      value: input.recent
        ? `${input.recent.settled} · ${input.recent.winRatePct.toFixed(1)}%`
        : '—',
      target: '≥ 15 · ≥ 52%',
    },
  ];
  return { ready: checks.every((check) => check.ok), checks };
}

function uniqueAssets(values: AgentAsset[] | undefined): AgentAsset[] {
  return [...new Set((values ?? []).filter((value) => AGENT_ASSETS.includes(value)))];
}

function uniqueWindows(values: AgentWindow[] | undefined): AgentWindow[] {
  return [...new Set((values ?? []).filter((value) => AGENT_WINDOWS.includes(value)))];
}

function finite(value: number | undefined, fallback: number): number {
  return Number.isFinite(value) ? (value as number) : fallback;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function round(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}
