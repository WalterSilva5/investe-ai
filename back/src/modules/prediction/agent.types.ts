/**
 * Tipos compartilhados do torneio de agentes PAPER da mesa de previsões.
 *
 * Cada agente tem carteira, tese/prompt e configuração próprios. O mesmo
 * snapshot de mercado alimenta todos; o ranking compara PnL realizado, ROI,
 * Brier, drawdown e amostra. Nada aqui executa ordem real.
 */

import type { RecentMetrics } from './agent.ledger';

export type AgentKind = 'quant' | 'llm';
export type AgentStatus = 'ACTIVE' | 'PAUSED' | 'RETIRED';
export type AgentAsset = 'BTC' | 'ETH' | 'SOL' | 'XRP';
export type AgentWindow = '5m' | '15m';

export const AGENT_ASSETS: AgentAsset[] = ['BTC', 'ETH', 'SOL', 'XRP'];
export const AGENT_WINDOWS: AgentWindow[] = ['5m', '15m'];

export interface AgentConfig {
  /** Edge líquido mínimo para entrar (após feeBuffer). */
  edgeThreshold: number;
  /** Colchão por contrato para fees/spread. */
  feeBuffer: number;
  /** Teto de edge: acima disso o modelo costuma estar overconfident. */
  maxEdge: number;
  /** 1 = fairP cru; <1 encolhe a probabilidade em direção ao preço. */
  probShrink: number;
  /** Edge extra exigido para comprar UP (0..0.1). */
  upEdgePenalty: number;
  /** Edge extra exigido para comprar DOWN (0..0.1). */
  downEdgePenalty: number;
  /** Piso de cotas por ordem. */
  minShares: number;
  /** Teto de cotas por ordem. */
  maxShares: number;
  /** Risco por entrada, em % do equity do agente (0.5..5). */
  riskPct: number;
  /** Ativos que o agente acompanha. */
  assets: AgentAsset[];
  /** Janelas que o agente acompanha. */
  windows: AgentWindow[];
  /** Só entra depois de N segundos da janela (0 = imediato). */
  minElapsedSec: number;
  /** Faixa de preço aceitável por contrato (evita 1¢/99¢). */
  minPrice: number;
  maxPrice: number;
  /** Máximo de entradas por slug de mercado. */
  maxTradesPerWindow: number;
  /** Inverte o lado do edge: compra o lado caro (aposta em reversão). */
  contrarian: boolean;
  /** Confiança mínima para o agente LLM executar (0..1). */
  minConfidence: number;
  /** Provedor/modelo do agente LLM (default: opencode). */
  providerId?: string;
  model?: string;
  temperature: number;
  /** Teto de tokens da decisão LLM (inclui raciocínio do modelo). */
  maxDecisionTokens: number;
}

export interface AgentPreset {
  id: string;
  name: string;
  kind: AgentKind;
  prompt: string;
  config: AgentConfig;
}

export interface AgentReadinessCheck {
  key: string;
  label: string;
  ok: boolean;
  value: string;
  target: string;
}

export interface AgentReadiness {
  ready: boolean;
  checks: AgentReadinessCheck[];
}

export interface AgentSummary {
  id: string;
  tenantId: string;
  name: string;
  kind: AgentKind;
  status: AgentStatus;
  generation: number;
  parentId: string | null;
  prompt: string;
  config: AgentConfig;
  initialBankroll: number;
  cash: number;
  equity: number;
  openCostUsd: number;
  pnlUsd: number;
  roiPct: number;
  trades: number;
  settled: number;
  wins: number;
  losses: number;
  winRatePct: number;
  brier: number | null;
  drawdownPct: number;
  score: number;
  /** Métricas do holdout recente (últimas 20 liquidações). */
  recent?: RecentMetrics;
  /** Score robusto usado pelo campeão/evolução (recente + Wilson). */
  fitnessScore?: number;
  readiness: AgentReadiness;
  lastRunAt: string | null;
  lastDecisionAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AgentTradeView {
  id: string;
  asset: string;
  window: string;
  marketSlug: string;
  outcome: string;
  side: string;
  shares: number;
  price: number;
  costUsd: number | null;
  proceedsUsd: number | null;
  pnlUsd: number | null;
  fairPAtEntry: number | null;
  model: string | null;
  resolvedUp: boolean | null;
  settledAt: string | null;
  createdAt: string;
}

export interface AgentSnapshotView {
  id: string;
  equity: number;
  cash: number;
  pnlUsd: number;
  drawdown: number;
  brier: number | null;
  trades: number;
  createdAt: string;
}

export interface AgentDecisionView {
  id: string;
  asset: string;
  window: string;
  marketSlug: string;
  action: string;
  confidence: number | null;
  sizePct: number | null;
  reason: string | null;
  raw: string | null;
  promptVersion: number;
  tokensIn: number | null;
  tokensOut: number | null;
  createdAt: string;
}

export interface AgentOpenPosition {
  asset: string;
  window: string;
  marketSlug: string;
  outcome: string;
  shares: number;
  costUsd: number;
  avgPrice: number;
  fairPAtEntry: number | null;
}

export interface AgentDetail extends AgentSummary {
  tradeHistory: AgentTradeView[];
  snapshots: AgentSnapshotView[];
  decisions: AgentDecisionView[];
  openPositions: AgentOpenPosition[];
}

export interface EvolutionView {
  id: string;
  generation: number;
  kind: string;
  summary: unknown;
  createdAt: string;
}

export interface AgentsOverview {
  agents: AgentSummary[];
  champion: AgentSummary | null;
  generation: number;
  evolution: EvolutionView | null;
  totals: {
    agents: number;
    active: number;
    settled: number;
    trades: number;
  };
}

export interface CreateAgentInput {
  name?: string;
  kind?: AgentKind;
  presetId?: string;
  prompt?: string;
  config?: Partial<AgentConfig>;
  initialBankroll?: number;
}

export interface UpdateAgentInput {
  name?: string;
  status?: AgentStatus;
  prompt?: string;
  config?: Partial<AgentConfig>;
}

export interface AgentDecisionResult {
  action: 'BUY_UP' | 'BUY_DOWN' | 'HOLD';
  confidence: number;
  sizePct: number;
  reason: string;
  raw: string;
  promptVersion: number;
  tokensIn: number;
  tokensOut: number;
}
