import { DOCUMENT } from '@angular/common';
import {
  Component,
  DestroyRef,
  OnDestroy,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { DialogModule } from 'primeng/dialog';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';

type AgentKind = 'quant' | 'llm';
type AgentStatus = 'ACTIVE' | 'PAUSED' | 'RETIRED';

interface AgentConfig {
  edgeThreshold?: number;
  feeBuffer?: number;
  maxEdge?: number;
  probShrink?: number;
  upEdgePenalty?: number;
  downEdgePenalty?: number;
  minShares?: number;
  maxShares?: number;
  riskPct?: number;
  assets?: string[];
  windows?: string[];
  minElapsedSec?: number;
  minPrice?: number;
  maxPrice?: number;
  maxTradesPerWindow?: number;
  contrarian?: boolean;
  minConfidence?: number;
}

interface ReadinessCheck {
  key: string;
  label: string;
  ok: boolean;
  value: string;
  target: string;
}

interface AgentReadiness {
  ready: boolean;
  checks: ReadinessCheck[];
}

interface AgentRecent {
  settled: number;
  wins: number;
  losses: number;
  winRatePct: number;
  roiPct: number;
  brier: number | null;
  drawdownPct: number;
  wilsonLowerPct: number;
}

interface AgentSummary {
  id: string;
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
  recent?: AgentRecent;
  fitnessScore?: number;
  readiness: AgentReadiness;
  lastRunAt: string | null;
  lastDecisionAt: string | null;
  createdAt: string;
  updatedAt: string;
}

interface AgentTradeView {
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

interface AgentSnapshotView {
  id: string;
  equity: number;
  cash: number;
  pnlUsd: number;
  drawdown: number;
  brier: number | null;
  trades: number;
  createdAt: string;
}

interface AgentDecisionView {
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

interface AgentOpenPosition {
  asset: string;
  window: string;
  marketSlug: string;
  outcome: string;
  shares: number;
  costUsd: number;
  avgPrice: number;
  fairPAtEntry: number | null;
}

interface AgentDetail extends AgentSummary {
  tradeHistory: AgentTradeView[];
  snapshots: AgentSnapshotView[];
  decisions: AgentDecisionView[];
  openPositions: AgentOpenPosition[];
}

interface EvolutionView {
  id: string;
  generation: number;
  kind: string;
  summary: unknown;
  createdAt: string;
}

interface AgentsOverview {
  agents: AgentSummary[];
  champion: AgentSummary | null;
  generation: number;
  evolution: EvolutionView | null;
  totals: { agents: number; active: number; settled: number; trades: number };
}

interface TournamentSession {
  id: string;
  status: 'RUNNING' | 'FOUND' | 'EXPIRED' | 'STOPPED';
  durationMin: number;
  startedAt: string;
  endsAt: string;
  endedAt: string | null;
  cycles: number;
  trades: number;
  settled: number;
  bestAgent: AgentSummary | null;
  foundAgent: AgentSummary | null;
  foundKind: 'promising' | 'ready' | null;
  autoLoop: boolean;
  loopGeneration: number;
  maxGenerations: number;
  parentRunId: string | null;
  reason: string | null;
  summary: unknown;
  createdAt: string;
}

interface TournamentState {
  active: TournamentSession | null;
  last: TournamentSession | null;
}

interface RunResult {
  ran: number;
  trades: number;
  settled: number;
  skipped: number;
  errors?: string[] | number | null;
  skipReasons?: Record<string, number>;
}

const SKIP_LABELS: Record<string, string> = {
  posicionado: 'já posicionado',
  llm_decidiu: 'LLM já decidiu',
  llm_hold: 'LLM HOLD',
  sem_edge: 'sem edge',
  fora_da_faixa: 'fora da faixa',
  edge_alto: 'edge alto',
  edge_lado: 'edge do lado',
  sem_tamanho: 'caixa/risco',
  sem_livro: 'sem livro',
  janela_nova: 'janela nova',
  liquidado: 'liquidado',
  sem_mercado: 'sem mercado',
};

interface EvolveResult {
  skipped?: string | boolean;
  generation: number;
  retired: number | string[];
  created: number | string[];
  champion: AgentSummary | string | null;
}

interface ExportResult {
  profileId: string;
  promptId: string;
  version: number;
  status: string;
  agentId: string;
  agentName: string;
}

interface PresetOption {
  id: string;
  name: string;
  kind: AgentKind;
}

interface ConfigChip {
  label: string;
  value: string;
}

interface ChartTick {
  y: number;
  label: string;
}

interface EquityChart {
  path: string;
  area: string;
  tone: 'pos' | 'neg';
  ticks: ChartTick[];
  dotX: number;
  dotY: number;
  first: number;
  last: number;
  start: string;
  end: string;
  flat: boolean;
}

const PRESETS: readonly PresetOption[] = [
  { id: 'edge-hunter', name: 'Edge Hunter', kind: 'quant' },
  { id: 'conservative', name: 'Conservador', kind: 'quant' },
  { id: 'aggressive', name: 'Agressivo', kind: 'quant' },
  { id: 'contrarian', name: 'Contrário', kind: 'quant' },
  { id: 'late-window', name: 'Janela Madura', kind: 'quant' },
  { id: 'price-band', name: 'Faixa Simétrica', kind: 'quant' },
  { id: 'calibrated', name: 'Calibrado', kind: 'quant' },
  { id: 'macro-skeptic', name: 'Cético de Mídia', kind: 'llm' },
  { id: 'momentum-scout', name: 'Momentum Scout', kind: 'llm' },
  { id: 'contrarian-analyst', name: 'Analista Contrário', kind: 'llm' },
];

const ARENA_STYLES = `
      app-prediction-agents {
        display: block;
      }

      .a-sr {
        position: absolute;
        width: 1px;
        height: 1px;
        overflow: hidden;
        clip: rect(0, 0, 0, 0);
        white-space: nowrap;
      }

      .arena {
        --a-bg: #0a0e14;
        --a-border: #1b2534;
        --a-text: #dbe6f5;
        --a-muted: #6b7c93;
        --a-green: #25e08a;
        --a-red: #ff4d64;
        --a-cyan: #4dd8ff;
        --a-amber: #ffb020;
        --a-violet: #b79cff;
        --mono: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
        position: relative;
        overflow: hidden;
        padding: 16px 18px;
        border: 1px solid var(--a-border);
        border-radius: 14px;
        background:
          radial-gradient(1100px 480px at 12% -18%, rgba(20, 54, 70, 0.55) 0%, transparent 62%),
          radial-gradient(900px 420px at 92% -10%, rgba(52, 34, 79, 0.45) 0%, transparent 58%),
          var(--a-bg);
        color: var(--a-text);
        font-family: Inter, 'Segoe UI', system-ui, sans-serif;
        font-size: 12px;
        font-variant-numeric: tabular-nums;
      }

      .arena::before {
        content: '';
        position: absolute;
        inset: 0;
        pointer-events: none;
        background-image:
          linear-gradient(rgba(148, 163, 184, 0.035) 1px, transparent 1px),
          linear-gradient(90deg, rgba(148, 163, 184, 0.035) 1px, transparent 1px);
        background-size: 30px 30px;
        mask-image: linear-gradient(to bottom, rgba(0, 0, 0, 0.85), transparent 70%);
      }

      .arena > * {
        position: relative;
        z-index: 1;
      }

      .arena .pos {
        color: var(--a-green);
      }

      .arena .neg {
        color: var(--a-red);
      }

      .a-head {
        display: flex;
        flex-wrap: wrap;
        align-items: flex-end;
        justify-content: space-between;
        gap: 14px 24px;
        padding-bottom: 12px;
        border-bottom: 1px solid var(--a-border);
      }

      .a-title-row {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px 10px;
      }

      .a-kicker {
        margin: 0 6px 0 0;
        color: #ffffff;
        font-family: var(--mono);
        font-size: clamp(17px, 2.1vw, 23px);
        font-weight: 800;
        letter-spacing: 0.13em;
        text-shadow: 0 0 22px rgba(37, 224, 138, 0.28);
      }

      .a-kicker::before {
        content: '';
        display: inline-block;
        width: 4px;
        height: 16px;
        margin-right: 9px;
        vertical-align: -2px;
        border-radius: 1px;
        background: var(--a-green);
        box-shadow: 0 0 12px rgba(37, 224, 138, 0.8);
      }

      .a-live {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        color: var(--a-green);
        font-family: var(--mono);
        font-size: 9.5px;
        font-weight: 800;
        letter-spacing: 0.16em;
      }

      .a-live i {
        width: 7px;
        height: 7px;
        border-radius: 50%;
        background: var(--a-green);
        box-shadow: 0 0 10px var(--a-green);
        animation: a-pulse 1.6s ease-in-out infinite;
      }

      .a-live.warn {
        color: var(--a-red);
      }

      .a-live.warn i {
        background: var(--a-red);
        box-shadow: 0 0 10px var(--a-red);
      }

      .a-badges {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 5px 7px;
        margin-top: 8px;
      }

      .a-tag {
        padding: 3px 6px;
        border: 1px solid var(--a-border);
        border-radius: 3px;
        color: var(--a-muted);
        font-family: var(--mono);
        font-size: 9.5px;
        font-weight: 700;
        letter-spacing: 0.12em;
        text-transform: uppercase;
        white-space: nowrap;
      }

      .a-tag.paper {
        color: var(--a-amber);
        border-color: rgba(255, 176, 32, 0.4);
        background: rgba(255, 176, 32, 0.07);
      }

      .a-tag.auto {
        color: #8fa6c4;
      }

      .a-tag.evo {
        color: var(--a-violet);
        border-color: rgba(183, 156, 255, 0.32);
        background: rgba(183, 156, 255, 0.05);
      }

      .a-sub {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 6px;
        margin-top: 7px;
        color: var(--a-muted);
        font-family: var(--mono);
        font-size: 10.5px;
        letter-spacing: 0.04em;
      }

      .a-sub .sep {
        color: #33445c;
      }

      .a-lead {
        max-width: 760px;
        margin: 7px 0 10px;
        color: var(--a-muted);
        font-size: 12.5px;
        line-height: 1.45;
      }

      .a-help-grid {
        display: grid;
        grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr);
        gap: 12px;
        margin-top: 12px;
      }

      .a-help-grid .a-help {
        margin-top: 0;
        height: fit-content;
      }

      .a-help {
        border: 1px solid var(--a-border);
        border-radius: 8px;
        background: rgba(9, 14, 21, 0.72);
      }

      .a-help.real {
        border-color: rgba(37, 224, 138, 0.28);
        background: linear-gradient(150deg, rgba(37, 224, 138, 0.055), rgba(9, 14, 21, 0.85));
      }

      .a-real-body {
        display: flex;
        flex-direction: column;
        gap: 7px;
        padding: 0 13px 12px;
      }

      .a-real-body p {
        margin: 0;
        color: var(--a-muted);
        font-size: 11.5px;
        line-height: 1.5;
      }

      .a-real-body b {
        color: var(--a-text);
      }

      .a-launch {
        display: flex;
        align-items: flex-start;
        gap: 10px;
        margin: 11px 0 2px;
        padding: 10px 12px;
        border: 1px solid rgba(37, 224, 138, 0.5);
        border-radius: 7px;
        background: linear-gradient(120deg, rgba(37, 224, 138, 0.16), rgba(37, 224, 138, 0.035));
        box-shadow: 0 0 22px rgba(37, 224, 138, 0.12);
      }

      .a-launch i {
        margin-top: 1px;
        color: var(--a-green);
        font-size: 18px;
      }

      .a-launch div {
        display: flex;
        flex-direction: column;
        gap: 3px;
      }

      .a-launch b {
        color: #d7ffe9;
        font-size: 12px;
        letter-spacing: 0.01em;
      }

      .a-launch span {
        color: var(--a-muted);
        font-size: 11px;
        line-height: 1.45;
      }

      .a-launch-link {
        align-self: flex-start;
        margin-top: 2px;
        color: var(--a-green);
        font-family: var(--mono);
        font-size: 9.5px;
        font-weight: 700;
        letter-spacing: 0.08em;
        text-decoration: none;
        text-transform: uppercase;
      }

      .a-launch-link:hover {
        text-decoration: underline;
      }

      .a-ondeck {
        display: flex;
        align-items: center;
        gap: 10px;
        margin: 11px 0 2px;
        padding: 9px 12px;
        border: 1px solid rgba(255, 184, 77, 0.35);
        border-radius: 7px;
        background: linear-gradient(120deg, rgba(255, 184, 77, 0.1), rgba(255, 184, 77, 0.02));
      }

      .a-ondeck i {
        color: #ffb84d;
        font-size: 17px;
      }

      .a-ondeck div {
        display: flex;
        flex: 1;
        flex-direction: column;
        gap: 2px;
      }

      .a-ondeck b {
        color: #ffe2b0;
        font-size: 11.5px;
      }

      .a-ondeck span {
        color: var(--a-muted);
        font-size: 10.5px;
        line-height: 1.4;
      }

      .a-ondeck-link {
        color: #ffb84d;
        font-family: var(--mono);
        font-size: 9px;
        font-weight: 700;
        letter-spacing: 0.06em;
        text-decoration: none;
        text-transform: uppercase;
        white-space: nowrap;
      }

      .a-ondeck-link:hover {
        text-decoration: underline;
      }

      .a-help-title {
        display: flex;
        align-items: center;
        gap: 7px;
        margin: 0;
        padding: 10px 13px;
        color: var(--a-text);
        font-family: var(--mono);
        font-size: 10px;
        font-weight: 700;
        letter-spacing: 0.12em;
        text-transform: uppercase;
      }

      .a-help-title i {
        color: var(--a-green);
        font-size: 11px;
      }

      .a-help-body {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 8px 18px;
        padding: 0 13px 10px;
      }

      .a-help-body p {
        margin: 0;
        color: var(--a-muted);
        font-size: 11.5px;
        line-height: 1.5;
      }

      .a-help-body b {
        color: var(--a-text);
      }

      .a-glossary {
        display: flex;
        flex-wrap: wrap;
        gap: 5px 16px;
        margin: 0 13px;
        padding: 9px 0 12px;
        border-top: 1px solid var(--a-border);
        color: var(--a-muted);
        font-size: 10.5px;
      }

      .a-glossary b {
        color: var(--a-text);
        font-weight: 700;
      }

      .a-run {
        margin-top: 8px;
        padding: 7px 10px;
        border: 1px solid var(--a-border);
        border-radius: 4px;
        background: rgba(7, 11, 17, 0.45);
        color: var(--a-muted);
        font-family: var(--mono);
        font-size: 10.5px;
        line-height: 1.4;
      }

      .a-session {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 14px;
        margin-top: 14px;
        padding: 12px 14px;
        border: 1px solid var(--a-border);
        border-radius: 8px;
        background: rgba(9, 14, 21, 0.78);
      }

      .a-session.active {
        border-color: rgba(37, 224, 138, 0.35);
        background: linear-gradient(135deg, rgba(37, 224, 138, 0.06), rgba(9, 14, 21, 0.9));
      }

      .a-session.found {
        border-color: rgba(37, 224, 138, 0.5);
        box-shadow: 0 0 22px rgba(37, 224, 138, 0.08);
      }

      .a-session-kicker {
        color: var(--a-muted);
        font-family: var(--mono);
        font-size: 8.5px;
        font-weight: 700;
        letter-spacing: 0.14em;
      }

      .a-session-title {
        margin-top: 4px;
        color: #ffffff;
        font-family: var(--mono);
        font-size: 15px;
        font-weight: 800;
        letter-spacing: -0.01em;
      }

      .a-session-sub {
        margin-top: 3px;
        color: var(--a-muted);
        font-family: var(--mono);
        font-size: 10px;
        line-height: 1.4;
      }

      .a-session-bar {
        height: 4px;
        max-width: 380px;
        margin-top: 8px;
        overflow: hidden;
        border-radius: 99px;
        background: #0b131f;
      }

      .a-session-bar i {
        display: block;
        height: 100%;
        border-radius: 99px;
        background: var(--a-green);
        box-shadow: 0 0 10px rgba(37, 224, 138, 0.35);
        transition: width 300ms ease;
      }

      .a-session-actions {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: flex-end;
        gap: 8px;
      }

      .a-session-duration {
        display: flex;
        align-items: center;
        gap: 6px;
        color: var(--a-muted);
        font-family: var(--mono);
        font-size: 10px;
        text-transform: uppercase;
        letter-spacing: 0.08em;
      }

      .a-session-duration select {
        min-height: 32px;
        padding: 6px 8px;
        border: 1px solid var(--a-border);
        border-radius: 4px;
        background: #0b131f;
        color: var(--a-text);
        font-family: var(--mono);
        font-size: 11px;
      }

      .a-session-loop {
        display: flex;
        align-items: center;
        gap: 6px;
        padding-right: 10px;
        border-right: 1px solid var(--a-border);
        color: var(--a-muted);
        font-family: var(--mono);
        font-size: 10px;
        letter-spacing: 0.06em;
        text-transform: uppercase;
        cursor: pointer;
      }

      .a-filter {
        display: flex;
        align-items: center;
        gap: 6px;
        color: var(--a-muted);
        font-family: var(--mono);
        font-size: 9.5px;
        text-transform: uppercase;
        letter-spacing: 0.06em;
        cursor: pointer;
      }

      .a-filter input {
        width: 13px;
        height: 13px;
        accent-color: var(--a-green);
      }

      .a-session-loop input {
        width: 14px;
        height: 14px;
        accent-color: var(--a-green);
      }

      .a-controls {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px;
      }

      .a-btn {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 7px 11px;
        border: 1px solid var(--a-border);
        border-radius: 4px;
        background: transparent;
        color: var(--a-text);
        font-family: var(--mono);
        font-size: 10px;
        font-weight: 700;
        letter-spacing: 0.08em;
        text-transform: uppercase;
        white-space: nowrap;
        cursor: pointer;
      }

      .a-btn .pi {
        font-size: 11px;
      }

      .a-btn.primary {
        color: #04140b;
        background: var(--a-green);
        border-color: var(--a-green);
        box-shadow: 0 0 16px rgba(37, 224, 138, 0.28);
      }

      .a-btn.ghost:hover {
        color: var(--a-green);
        border-color: var(--a-green);
      }

      .a-btn.danger {
        color: var(--a-red);
        border-color: rgba(255, 77, 100, 0.4);
      }

      .a-btn.danger:hover,
      .a-btn.danger.armed {
        color: #ffffff;
        background: rgba(255, 77, 100, 0.18);
        border-color: var(--a-red);
      }

      .a-btn:disabled {
        opacity: 0.5;
        cursor: not-allowed;
      }

      .a-btn:focus-visible,
      .a-icon-btn:focus-visible,
      .a-link:focus-visible,
      .a-kind-btn:focus-visible {
        outline: 2px solid #4dd8ff;
        outline-offset: 1px;
      }

      .a-table tbody tr:focus-visible {
        outline: 1px solid #4dd8ff;
        outline-offset: -1px;
      }

      .a-alert {
        display: flex;
        align-items: flex-start;
        gap: 8px;
        margin-top: 12px;
        padding: 8px 10px;
        border: 1px solid rgba(255, 77, 100, 0.35);
        border-radius: 4px;
        background: rgba(255, 77, 100, 0.07);
        color: #ff8a99;
        font-family: var(--mono);
        font-size: 11.5px;
        line-height: 1.45;
      }

      .a-alert b {
        letter-spacing: 0.12em;
      }

      .a-alert .a-x,
      .a-note .a-x {
        margin-left: auto;
        padding: 0 2px;
        border: 0;
        background: none;
        color: inherit;
        font-size: 14px;
        line-height: 1;
        cursor: pointer;
      }

      .a-note {
        display: flex;
        align-items: flex-start;
        gap: 8px;
        margin-top: 12px;
        padding: 8px 10px;
        border: 1px solid rgba(77, 216, 255, 0.3);
        border-radius: 4px;
        background: rgba(77, 216, 255, 0.05);
        color: #9db9cc;
        font-family: var(--mono);
        font-size: 11.5px;
        line-height: 1.45;
      }

      .a-champ {
        display: grid;
        grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr);
        gap: 14px;
        margin-top: 14px;
        padding: 13px 15px;
        border: 1px solid rgba(37, 224, 138, 0.3);
        border-radius: 8px;
        background: linear-gradient(135deg, rgba(37, 224, 138, 0.07), rgba(9, 14, 21, 0.9) 55%);
        box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.03);
      }

      .a-champ-top {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }

      .a-eyebrow {
        color: var(--a-muted);
        font-family: var(--mono);
        font-size: 9px;
        font-weight: 700;
        letter-spacing: 0.16em;
        text-transform: uppercase;
      }

      .a-ready {
        padding: 3px 7px;
        border-radius: 3px;
        font-family: var(--mono);
        font-size: 9px;
        font-weight: 800;
        letter-spacing: 0.1em;
        white-space: nowrap;
      }

      .a-ready.ok {
        color: #04140b;
        background: var(--a-green);
        box-shadow: 0 0 16px rgba(37, 224, 138, 0.3);
      }

      .a-ready.warn {
        color: var(--a-amber);
        border: 1px solid rgba(255, 176, 32, 0.4);
        background: rgba(255, 176, 32, 0.07);
      }

      .a-champ-name {
        margin: 6px 0 2px;
        color: #ffffff;
        font-family: var(--mono);
        font-size: clamp(20px, 2.4vw, 27px);
        font-weight: 800;
        letter-spacing: -0.01em;
      }

      .a-champ-kpis {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 7px;
        margin-top: 10px;
      }

      .a-kpi {
        min-width: 0;
        padding: 6px 7px;
        border: 1px solid var(--a-border);
        border-radius: 4px;
        background: rgba(7, 11, 17, 0.55);
      }

      .a-kpi span {
        display: block;
        color: #5d6f87;
        font-family: var(--mono);
        font-size: 8px;
        font-weight: 700;
        letter-spacing: 0.12em;
        text-transform: uppercase;
        white-space: nowrap;
      }

      .a-kpi b {
        display: block;
        margin-top: 2px;
        overflow: hidden;
        color: #ffffff;
        font-family: var(--mono);
        font-size: 13px;
        font-weight: 800;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .a-champ-foot {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        margin-top: 9px;
        color: #5d6f87;
        font-family: var(--mono);
        font-size: 10px;
        line-height: 1.45;
      }

      .a-link {
        padding: 0;
        border: 0;
        background: none;
        color: var(--a-green);
        font-family: var(--mono);
        font-size: 10px;
        font-weight: 700;
        letter-spacing: 0.08em;
        text-transform: uppercase;
        cursor: pointer;
      }

      .a-link:hover {
        text-decoration: underline;
      }

      .a-check-panel {
        min-width: 0;
      }

      .a-mini-label {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: 8px;
        margin-bottom: 6px;
        color: #5d6f87;
        font-family: var(--mono);
        font-size: 8.5px;
        font-weight: 700;
        letter-spacing: 0.14em;
        text-transform: uppercase;
      }

      .a-mini-label em {
        color: #3d4d61;
        font-size: 8px;
        font-style: normal;
      }

      .a-check {
        display: grid;
        grid-template-columns: 14px minmax(0, 1fr) auto auto;
        align-items: baseline;
        gap: 7px;
        padding: 4px 0;
        border-bottom: 1px dashed rgba(148, 163, 184, 0.12);
        font-family: var(--mono);
        font-size: 10px;
      }

      .a-check:last-child {
        border-bottom: 0;
      }

      .a-check i {
        font-style: normal;
        font-weight: 800;
      }

      .a-check.ok i {
        color: var(--a-green);
      }

      .a-check.off i {
        color: var(--a-red);
      }

      .a-check span {
        overflow: hidden;
        color: #9fb0c6;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .a-check b {
        color: var(--a-text);
        font-size: 10px;
        white-space: nowrap;
      }

      .a-check em {
        color: #46586f;
        font-size: 8.5px;
        font-style: normal;
        white-space: nowrap;
      }

      .a-panel {
        position: relative;
        min-width: 0;
        margin-top: 12px;
        padding: 11px 13px 12px;
        border: 1px solid var(--a-border);
        border-radius: 7px;
        background: linear-gradient(180deg, rgba(18, 26, 38, 0.94), rgba(9, 14, 21, 0.94));
        box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.025);
      }

      .a-panel::before {
        content: '';
        position: absolute;
        top: 0;
        left: 0;
        width: 30px;
        height: 2px;
        background: var(--a-green);
        opacity: 0.65;
      }

      .a-panel-head {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 7px;
        margin-bottom: 9px;
        color: var(--a-muted);
        font-family: var(--mono);
        font-size: 9.5px;
        font-weight: 700;
        letter-spacing: 0.16em;
        text-transform: uppercase;
      }

      .a-panel-head .idx {
        color: var(--a-green);
        letter-spacing: 0.08em;
        opacity: 0.75;
      }

      .a-grow {
        flex: 1;
      }

      .a-hint {
        color: #46586f;
        font-size: 8.5px;
        letter-spacing: 0.08em;
        white-space: nowrap;
      }

      .a-empty {
        padding: 8px 0;
        color: var(--a-muted);
        font-family: var(--mono);
        font-size: 10.5px;
        line-height: 1.5;
      }

      .a-table-wrap {
        overflow-x: auto;
      }

      .a-table {
        width: 100%;
        min-width: 980px;
        border-collapse: collapse;
        font-family: var(--mono);
        font-size: 10.5px;
      }

      .a-table th {
        padding: 5px 7px;
        border-bottom: 1px solid var(--a-border);
        background: rgba(7, 11, 17, 0.35);
        color: #5d6f87;
        font-size: 8.5px;
        font-weight: 700;
        letter-spacing: 0.12em;
        text-align: right;
        text-transform: uppercase;
        white-space: nowrap;
      }

      .a-table th:first-child,
      .a-table th:nth-child(2),
      .a-table td:first-child,
      .a-table td:nth-child(2) {
        text-align: left;
      }

      .a-table td {
        padding: 6px 7px;
        border-bottom: 1px dashed rgba(148, 163, 184, 0.12);
        color: #c3d2e4;
        text-align: right;
        white-space: nowrap;
      }

      .a-table tbody tr {
        cursor: pointer;
        transition: background-color 120ms ease;
      }

      .a-table tbody tr:hover {
        background: rgba(77, 216, 255, 0.045);
      }

      .a-table tbody tr.champ {
        background: linear-gradient(90deg, rgba(37, 224, 138, 0.09), transparent 70%);
      }

      .a-table tbody tr.champ td:first-child {
        box-shadow: inset 3px 0 0 var(--a-green);
      }

      .a-table tbody tr.sel {
        background: rgba(77, 216, 255, 0.06);
        outline: 1px solid rgba(77, 216, 255, 0.45);
        outline-offset: -1px;
      }

      .a-table tbody tr.retired {
        opacity: 0.55;
      }

      .a-table.trades {
        min-width: 900px;
      }

      .a-name-cell {
        display: flex;
        flex-direction: column;
        gap: 3px;
        min-width: 190px;
      }

      .a-name-main {
        display: flex;
        align-items: center;
        gap: 6px;
        color: #ffffff;
        font-size: 11.5px;
        font-weight: 700;
        white-space: nowrap;
      }

      .a-crown {
        color: var(--a-green);
        font-size: 10px;
      }

      .a-name-meta {
        display: flex;
        align-items: center;
        gap: 5px;
        color: #5d6f87;
        font-size: 8.5px;
        letter-spacing: 0.08em;
        text-transform: uppercase;
      }

      .a-kind {
        padding: 1px 4px;
        border-radius: 3px;
        font-size: 8px;
        font-weight: 800;
        letter-spacing: 0.1em;
      }

      .a-kind.quant {
        color: var(--a-cyan);
        border: 1px solid rgba(77, 216, 255, 0.32);
        background: rgba(77, 216, 255, 0.05);
      }

      .a-kind.llm {
        color: var(--a-violet);
        border: 1px solid rgba(183, 156, 255, 0.32);
        background: rgba(183, 156, 255, 0.06);
      }

      .a-gen {
        color: #46586f;
      }

      .a-status {
        padding: 1px 5px;
        border: 1px solid var(--a-border);
        border-radius: 3px;
        font-size: 8.5px;
        font-weight: 800;
        letter-spacing: 0.1em;
      }

      .a-status.active {
        color: var(--a-green);
        border-color: rgba(37, 224, 138, 0.35);
        background: rgba(37, 224, 138, 0.06);
      }

      .a-status.paused {
        color: var(--a-amber);
        border-color: rgba(255, 176, 32, 0.35);
        background: rgba(255, 176, 32, 0.06);
      }

      .a-status.retired {
        color: #8296ad;
      }

      .a-row-actions {
        display: flex;
        justify-content: flex-end;
        gap: 4px;
      }

      .a-icon-btn {
        display: inline-grid;
        place-items: center;
        width: 24px;
        height: 22px;
        border: 1px solid var(--a-border);
        border-radius: 3px;
        background: transparent;
        color: #8fa6c4;
        font-size: 11px;
        cursor: pointer;
      }

      .a-icon-btn:hover {
        color: var(--a-green);
        border-color: var(--a-green);
      }

      .a-icon-btn.danger:hover,
      .a-icon-btn.armed {
        color: var(--a-red);
        border-color: rgba(255, 77, 100, 0.5);
        background: rgba(255, 77, 100, 0.12);
      }

      .a-icon-btn:disabled {
        opacity: 0.4;
        cursor: not-allowed;
      }

      .a-detail {
        margin-top: 14px;
        padding: 12px 14px 4px;
        border: 1px solid rgba(77, 216, 255, 0.24);
        border-radius: 8px;
        background: linear-gradient(180deg, rgba(11, 18, 27, 0.96), rgba(8, 12, 18, 0.96));
        scroll-margin-top: 16px;
      }

      .a-detail-head {
        display: flex;
        flex-wrap: wrap;
        align-items: flex-start;
        justify-content: space-between;
        gap: 10px 16px;
        padding-bottom: 10px;
        border-bottom: 1px solid var(--a-border);
      }

      .a-detail-title {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px;
        margin: 4px 0 3px;
        color: #ffffff;
        font-family: var(--mono);
        font-size: clamp(17px, 2vw, 22px);
        font-weight: 800;
      }

      .a-detail-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
      }

      .a-detail-grid {
        display: grid;
        grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr);
        gap: 12px;
      }

      .a-detail-grid.two {
        grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
      }

      .a-prompt {
        max-height: 230px;
        margin: 0;
        overflow: auto;
        padding: 9px 10px;
        border: 1px solid #14202e;
        border-radius: 5px;
        background: #070b11;
        color: #c3d2e4;
        font-family: var(--mono);
        font-size: 10.5px;
        line-height: 1.55;
        white-space: pre-wrap;
        overflow-wrap: anywhere;
      }

      .a-cfgs {
        display: flex;
        flex-wrap: wrap;
        gap: 5px;
        margin-top: 9px;
      }

      .a-cfg {
        padding: 3px 6px;
        border: 1px solid var(--a-border);
        border-radius: 3px;
        color: #5d6f87;
        font-family: var(--mono);
        font-size: 8.5px;
        letter-spacing: 0.06em;
        text-transform: uppercase;
      }

      .a-cfg b {
        margin-left: 3px;
        color: var(--a-text);
        font-size: 9.5px;
      }

      .a-chart {
        display: block;
        width: 100%;
        height: auto;
        max-height: 250px;
      }

      .a-chart .gl {
        stroke: #223044;
        stroke-width: 1;
        stroke-dasharray: 2 4;
      }

      .a-chart .axis {
        fill: #53657c;
        font-family: var(--mono);
        font-size: 9px;
        letter-spacing: 0.06em;
      }

      .a-eq-line {
        fill: none;
        stroke: var(--a-green);
        stroke-width: 1.8;
        filter: drop-shadow(0 0 4px rgba(37, 224, 138, 0.45));
      }

      .a-eq-line.neg {
        stroke: var(--a-red);
        filter: drop-shadow(0 0 4px rgba(255, 77, 100, 0.4));
      }

      .a-eq-area {
        opacity: 0.9;
      }

      .a-dot {
        fill: #ffffff;
        stroke: var(--a-green);
        stroke-width: 2;
      }

      .a-dot.neg {
        stroke: var(--a-red);
      }

      .a-chart-foot {
        display: flex;
        flex-wrap: wrap;
        justify-content: space-between;
        gap: 6px 12px;
        margin-top: 4px;
        color: #5d6f87;
        font-family: var(--mono);
        font-size: 9px;
        letter-spacing: 0.06em;
        text-transform: uppercase;
      }

      .a-chart-foot b {
        color: var(--a-text);
        font-size: 10px;
      }

      .a-kv {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: 10px;
        padding: 5px 0;
        border-bottom: 1px dashed rgba(148, 163, 184, 0.12);
      }

      .a-kv:last-child {
        border-bottom: 0;
      }

      .a-kv > span {
        color: var(--a-muted);
        font-family: var(--mono);
        font-size: 9px;
        letter-spacing: 0.09em;
        text-transform: uppercase;
      }

      .a-kv > b {
        color: var(--a-text);
        font-family: var(--mono);
        font-size: 12px;
        font-weight: 700;
        white-space: nowrap;
      }

      .a-pos {
        display: grid;
        grid-template-columns: minmax(0, 1.6fr) 0.6fr 0.7fr 0.7fr 0.7fr 0.7fr;
        align-items: baseline;
        gap: 8px;
        min-width: 460px;
        padding: 6px 0;
        border-bottom: 1px dashed rgba(148, 163, 184, 0.12);
        font-family: var(--mono);
        font-size: 10px;
      }

      .a-pos-wrap {
        overflow-x: auto;
      }

      .a-pos.head {
        border-bottom: 1px solid var(--a-border);
        color: #5d6f87;
        font-size: 8.5px;
        letter-spacing: 0.1em;
        text-transform: uppercase;
      }

      .a-pos:last-child {
        border-bottom: 0;
      }

      .a-pos .mkt {
        overflow: hidden;
        color: #c3d2e4;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .a-pos .mkt small {
        display: block;
        color: #46586f;
        font-size: 8.5px;
      }

      .a-pos .num {
        color: var(--a-text);
        text-align: right;
      }

      .a-pill {
        padding: 1px 5px;
        border-radius: 3px;
        font-size: 8.5px;
        font-weight: 800;
      }

      .a-pill.up {
        color: var(--a-green);
        border: 1px solid rgba(37, 224, 138, 0.3);
        background: rgba(37, 224, 138, 0.08);
      }

      .a-pill.down {
        color: var(--a-red);
        border: 1px solid rgba(255, 77, 100, 0.3);
        background: rgba(255, 77, 100, 0.08);
      }

      .a-set,
      .a-open {
        padding: 1px 5px;
        border-radius: 3px;
        font-size: 8px;
        font-weight: 800;
        letter-spacing: 0.08em;
      }

      .a-set {
        color: var(--a-cyan);
        border: 1px solid rgba(77, 216, 255, 0.3);
        background: rgba(77, 216, 255, 0.05);
      }

      .a-open {
        color: var(--a-amber);
        border: 1px solid rgba(255, 176, 32, 0.3);
        background: rgba(255, 176, 32, 0.05);
      }

      .a-dec {
        padding: 8px 0;
        border-bottom: 1px dashed rgba(148, 163, 184, 0.12);
      }

      .a-dec:last-child {
        border-bottom: 0;
      }

      .a-dec-head {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 6px 8px;
        font-family: var(--mono);
        font-size: 10px;
      }

      .a-dec-action {
        padding: 1px 5px;
        border: 1px solid var(--a-border);
        border-radius: 3px;
        color: #8fa6c4;
        font-size: 8.5px;
        font-weight: 800;
        letter-spacing: 0.08em;
      }

      .a-dec-action.buy-up {
        color: var(--a-green);
        border-color: rgba(37, 224, 138, 0.35);
        background: rgba(37, 224, 138, 0.06);
      }

      .a-dec-action.buy-down {
        color: var(--a-red);
        border-color: rgba(255, 77, 100, 0.35);
        background: rgba(255, 77, 100, 0.06);
      }

      .a-dec-head b {
        color: var(--a-text);
      }

      .a-dec-meta {
        margin-left: auto;
        color: #46586f;
        font-size: 8.5px;
        letter-spacing: 0.05em;
      }

      .a-dec-reason {
        margin: 5px 0 0;
        color: #9fb0c6;
        font-size: 11px;
        line-height: 1.5;
      }

      .a-dec-raw {
        margin-top: 5px;
        padding: 4px 7px;
        border: 1px dashed #223044;
        border-radius: 4px;
      }

      .a-dec-raw summary {
        color: #5d6f87;
        font-family: var(--mono);
        font-size: 8.5px;
        letter-spacing: 0.1em;
        text-transform: uppercase;
        cursor: pointer;
      }

      .a-dec-raw pre {
        max-height: 180px;
        margin: 6px 0 2px;
        overflow: auto;
        color: #8fa6c4;
        font-family: var(--mono);
        font-size: 9.5px;
        line-height: 1.5;
        white-space: pre-wrap;
        overflow-wrap: anywhere;
      }

      .a-foot {
        display: flex;
        flex-wrap: wrap;
        align-items: baseline;
        justify-content: space-between;
        gap: 6px 18px;
        margin-top: 12px;
        padding-top: 10px;
        border-top: 1px solid var(--a-border);
        color: #46586f;
        font-family: var(--mono);
        font-size: 9.5px;
        letter-spacing: 0.03em;
        line-height: 1.5;
      }

      .p-dialog.a-dialog {
        --a-border: #1b2534;
        --a-text: #dbe6f5;
        --a-green: #25e08a;
        --a-red: #ff4d64;
        --mono: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
        border: 1px solid #1b2534;
        border-radius: 10px;
        background: #0b111a;
        color: #dbe6f5;
        font-family: Inter, 'Segoe UI', system-ui, sans-serif;
        box-shadow: 0 24px 60px rgba(0, 0, 0, 0.55);
      }

      .a-dialog .p-dialog-header {
        padding: 14px 16px 8px;
        background: transparent;
        color: #ffffff;
      }

      .a-dialog .p-dialog-title {
        font-family: var(--mono);
        font-size: 12.5px;
        font-weight: 800;
        letter-spacing: 0.14em;
        text-transform: uppercase;
      }

      .a-dialog .p-dialog-content {
        padding: 4px 16px 8px;
        background: transparent;
        color: #dbe6f5;
      }

      .a-dialog .p-dialog-footer {
        display: flex;
        justify-content: flex-end;
        gap: 8px;
        padding: 10px 16px 14px;
        border-top: 1px solid #1b2534;
        background: transparent;
      }

      .a-dialog .p-dialog-close-button .p-button {
        width: 28px;
        height: 28px;
        padding: 0;
        border: 0;
        background: transparent;
        color: #8fa6c4;
      }

      .a-dialog .p-dialog-close-button .p-button:hover {
        background: rgba(255, 255, 255, 0.07);
        color: #ffffff;
      }

      .a-field {
        margin-top: 12px;
      }

      .a-field > label {
        display: block;
        margin-bottom: 5px;
        color: #6b7c93;
        font-family: var(--mono);
        font-size: 9px;
        font-weight: 700;
        letter-spacing: 0.14em;
        text-transform: uppercase;
      }

      .a-input {
        width: 100%;
        padding: 9px 10px;
        border: 1px solid #1b2534;
        border-radius: 4px;
        background: #070b11;
        color: #dbe6f5;
        font-family: var(--mono);
        font-size: 11.5px;
        outline: none;
        color-scheme: dark;
      }

      .a-input:focus {
        border-color: #25e08a;
        box-shadow: 0 0 0 2px rgba(37, 224, 138, 0.16);
      }

      .a-kind-row {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 6px;
      }

      .a-kind-btn {
        padding: 8px 6px;
        border: 1px solid #1b2534;
        border-radius: 4px;
        background: transparent;
        color: #6b7c93;
        font-family: var(--mono);
        font-size: 10px;
        font-weight: 700;
        letter-spacing: 0.1em;
        text-transform: uppercase;
        cursor: pointer;
      }

      .a-kind-btn.on {
        color: #04140b;
        background: #25e08a;
        border-color: #25e08a;
      }

      .a-kind-btn:hover:not(.on) {
        color: #dbe6f5;
        border-color: #33475f;
      }

      .a-dialog-hint {
        margin-top: 10px;
        color: #46586f;
        font-family: var(--mono);
        font-size: 9.5px;
        line-height: 1.5;
      }

      @media (max-width: 1180px) {
        .a-champ {
          grid-template-columns: 1fr;
        }

        .a-champ-kpis {
          grid-template-columns: repeat(3, minmax(0, 1fr));
        }

        .a-detail-grid,
        .a-detail-grid.two {
          grid-template-columns: 1fr;
        }
      }

      @media (max-width: 760px) {
        .a-head {
          align-items: flex-start;
        }

        .a-controls {
          width: 100%;
        }

        .a-btn {
          flex: 1 1 auto;
          justify-content: center;
        }

        .a-champ-kpis {
          grid-template-columns: repeat(2, minmax(0, 1fr));
        }

        .a-check {
          grid-template-columns: 14px minmax(0, 1fr) auto;
        }

        .a-check em {
          grid-column: 2 / 4;
        }

        .a-detail {
          padding: 10px;
        }

        .a-dec-meta {
          width: 100%;
          margin-left: 0;
        }
      }

      @media (max-width: 640px) {
        .arena {
          padding: 12px;
        }
      }

      @keyframes a-pulse {
        0%,
        100% {
          opacity: 1;
          transform: scale(1);
        }
        50% {
          opacity: 0.45;
          transform: scale(0.82);
        }
      }

      @media (prefers-reduced-motion: reduce) {
        .a-live i {
          animation: none;
        }
      }
`;

/**
 * Laboratório de estratégias PAPER da mesa de previsões.
 * Consome /prediction/agents em ciclo de 5s e o detalhe da estratégia selecionada
 * em ciclo de 8s. Ranking, prontidão e otimização são apenas simulação.
 */
@Component({
  selector: 'app-prediction-agents',
  imports: [FormsModule, RouterModule, DialogModule],
  template: `
    <h1 class="a-sr">Laboratório de estratégias</h1>

    <div class="arena">
      <header class="a-head">
        <div>
          <div class="a-title-row">
            <h2 class="a-kicker">LABORATÓRIO DE ESTRATÉGIAS</h2>
            <span class="a-live" [class.warn]="!!error()">
              <i></i>{{ error() ? 'OFFLINE' : 'AO VIVO' }}
            </span>
          </div>
          <p class="a-lead">
            Teste estratégias com US$ 1.000 simulados e veja qual tem o melhor resultado.
            Nenhum valor aqui é dinheiro real.
          </p>
          <div class="a-badges">
            <span class="a-tag paper">SIMULADO</span>
            <span class="a-tag">{{ totals().agents }} estratégias</span>
            <span class="a-tag auto">ATUALIZA 5s</span>
          </div>
          <div class="a-sub">
            <span>Atualizado {{ syncLabel() }}</span>
            <span class="sep">/</span>
            <span>{{ totals().active }} em teste</span>
            <span class="sep">/</span>
            <span>{{ totals().trades }} operações</span>
            <span class="sep">/</span>
            <span>{{ totals().settled }} encerradas</span>
          </div>
          @if (lastRunText(); as runText) {
            <div class="a-run">{{ runText }}</div>
          }
        </div>

        <div class="a-controls">
          <button type="button" class="a-btn primary" [disabled]="running()" (click)="runCycle()" title="Executa uma rodada manual de teste, sem esperar o próximo ciclo">
            <i
              class="pi"
              [class.pi-play]="!running()"
              [class.pi-spinner]="running()"
              [class.pi-spin]="running()"
            ></i>
            Rodar uma rodada
          </button>
          <button type="button" class="a-btn ghost" [disabled]="evolving()" (click)="evolve()" title="Cria novas estratégias a partir das melhores e aposenta as piores">
            <i
              class="pi"
              [class.pi-sparkles]="!evolving()"
              [class.pi-spinner]="evolving()"
              [class.pi-spin]="evolving()"
            ></i>
            Gerar variações
          </button>
          <button type="button" class="a-btn ghost" (click)="refresh()">
            <i class="pi pi-refresh" [class.pi-spin]="syncing()"></i>
            Atualizar
          </button>
          <button type="button" class="a-btn ghost" (click)="openCreate()">
            <i class="pi pi-plus"></i>
            Nova estratégia
          </button>
        </div>
      </header>

      <section
        class="a-session"
        [class.active]="!!activeSession()"
        [class.found]="lastSession()?.status === 'FOUND'"
      >
        <div>
          <div class="a-session-kicker">TESTE AUTOMÁTICO · SIMULADO</div>
          @if (activeSession(); as s) {
            <div class="a-session-title">
              Teste em andamento · faltam {{ sessionRemaining() }}
              {{ s.autoLoop ? ' · tentativa ' + s.loopGeneration + '/' + s.maxGenerations : '' }}
            </div>
            <div class="a-session-sub">
              {{ s.durationMin }} min por teste · Rodadas {{ s.cycles }} · Operações {{ s.trades }} ·
              Encerradas {{ s.settled }} ·
              {{ s.autoLoop ? 'repete e otimiza ao terminar' : 'teste único' }}
            </div>
            <div class="a-session-bar"><i [style.width.%]="sessionProgress()"></i></div>
          } @else if (lastSession(); as s) {
            <div class="a-session-title">
              {{ sessionTitle(s) }} ·
              {{ s.foundAgent?.name || s.bestAgent?.name || 'sem estratégia' }}
            </div>
            <div class="a-session-sub">
              @if (s.trades > 0) {
                {{ s.foundKind ? foundKindLabel(s.foundKind) : 'sem candidata' }} ·
                Rodadas {{ s.cycles }} · Operações {{ s.trades }} · Encerradas {{ s.settled }}
              } @else {
                Ela já atendia aos critérios de boa candidata antes deste teste; nenhuma operação nova foi necessária.
              }
              {{ s.autoLoop ? ' · tentativa ' + s.loopGeneration + '/' + s.maxGenerations : '' }}
              @if (s.reason === 'manual') { · parada manual }
            </div>
          } @else {
            <div class="a-session-title">Nenhum teste ativo</div>
            <div class="a-session-sub">
              Escolha o tempo e comece. O sistema para sozinho ao encontrar uma boa estratégia.
            </div>
          }
        </div>

        <div class="a-session-actions">
          @if (activeSession()) {
            <button
              type="button"
              class="a-btn ghost"
              [disabled]="sessionStopping()"
              (click)="stopSession()"
            >
              <i class="pi" [class.pi-stop]="!sessionStopping()" [class.pi-spinner]="sessionStopping()" [class.pi-spin]="sessionStopping()"></i>
              Parar teste
            </button>
          } @else {
            <label class="a-session-loop">
              <input type="checkbox" [(ngModel)]="autoLoop" />
              Repetir e otimizar
            </label>
            @if (autoLoop) {
              <label class="a-session-duration">
                Tentativas
                <select [(ngModel)]="maxGenerations">
                  @for (gen of maxGenerationOptions; track gen) {
                    <option [ngValue]="gen">{{ gen }}</option>
                  }
                </select>
              </label>
            }
            <label class="a-session-duration">
              Tempo por teste
              <select [(ngModel)]="durationMin">
                @for (min of durationOptions; track min) {
                  <option [ngValue]="min">{{ min }} min</option>
                }
              </select>
            </label>
            <button
              type="button"
              class="a-btn primary"
              [disabled]="sessionStarting()"
              (click)="startSession()"
            >
              <i class="pi" [class.pi-play]="!sessionStarting()" [class.pi-spinner]="sessionStarting()" [class.pi-spin]="sessionStarting()"></i>
              {{ sessionStarting() ? 'Iniciando…' : 'Começar teste' }}
            </button>
            @if (lastSession()?.foundAgent || lastSession()?.bestAgent; as agent) {
              <button type="button" class="a-btn ghost" (click)="selectAgent(agent)">
                Ver detalhes
              </button>
            }
          }
        </div>
      </section>

      @if (error()) {
        <div class="a-alert">
          <b>OFFLINE</b>
          <span>{{ error() }}</span>
          <button type="button" class="a-x" aria-label="Fechar aviso" (click)="error.set(null)">×</button>
        </div>
      }

      @if (actionError()) {
        <div class="a-alert">
          <b>ERRO</b>
          <span>{{ actionError() }}</span>
          <button
            type="button"
            class="a-x"
            aria-label="Fechar erro"
            (click)="actionError.set(null)"
          >
            ×
          </button>
        </div>
      }

      @if (notice(); as n) {
        <div class="a-note">
          <span>{{ n }}</span>
          <button type="button" class="a-x" aria-label="Fechar aviso" (click)="clearNotice()">×</button>
        </div>
      }

      @if (exported(); as ex) {
        <div class="a-note">
          <span>
            Perfil <b>{{ ex.profileId }}</b> (v{{ ex.version }}) criado a partir de {{ ex.agentName }}.
            <a
              class="a-launch-link"
              [routerLink]="['/app/prompts']"
              [queryParams]="{ profile: ex.profileId }"
            >abrir em prompts →</a>
          </span>
          <button type="button" class="a-x" aria-label="Fechar aviso" (click)="exported.set(null)">×</button>
        </div>
      }

      @if (champion(); as ch) {
        <section class="a-champ">
          <div>
            <div class="a-champ-top">
              <span class="a-eyebrow">MELHOR ESTRATÉGIA · {{ kindLabel(ch.kind) }} · V{{ ch.generation }}</span>
              <span class="a-ready" [class.ok]="ch.readiness.ready" [class.warn]="!ch.readiness.ready">
                {{ ch.readiness.ready ? 'PRONTA PARA AVALIAÇÃO REAL' : 'EM TESTES' }}
              </span>
            </div>
            <h3 class="a-champ-name">{{ ch.name }}</h3>
            <div class="a-sub">
              <span [class]="'a-status ' + statusClass(ch.status)">{{ statusLabel(ch.status) }}</span>
              <span class="sep">/</span>
              <span>{{ num(ch.trades) }} operações · {{ ch.settled ? pct(ch.winRatePct) : '—' }} de acertos</span>
              <span class="sep">/</span>
              <span>última atualização {{ ch.lastRunAt ? shortDate(ch.lastRunAt) : '—' }}</span>
            </div>
            @if (ch.readiness.ready) {
              <div class="a-launch">
                <i class="pi pi-check-circle" aria-hidden="true"></i>
                <div>
                  <b>PRONTA PARA AVALIAÇÃO COM DINHEIRO REAL</b>
                  <span>
                    Essa estratégia passou em todos os critérios. Comece pequeno, execute manualmente
                    e compare o resultado real com o simulado. A plataforma não envia ordens e o
                    resultado passado não garante o futuro.
                  </span>
                  <a class="a-launch-link" href="#como-usar">Ver passo a passo →</a>
                </div>
              </div>
            } @else {
              <div class="a-ondeck">
                <i class="pi pi-hourglass" aria-hidden="true"></i>
                <div>
                  <b>Ainda em simulação.</b>
                  <span>
                    {{ readinessGap(ch) }}. Quando todos os critérios fecharem, esta faixa fica
                    verde e mostra o passo a passo para usar de verdade.
                  </span>
                </div>
                <a class="a-ondeck-link" href="#como-usar">Ver como usar →</a>
              </div>
            }
            <div class="a-champ-kpis">
              <div class="a-kpi">
                <span>Pontuação</span>
                <b>{{ num(ch.score, 2) }}</b>
              </div>
              <div class="a-kpi">
                <span>Saldo</span>
                <b>{{ usd(ch.equity) }}</b>
              </div>
              <div class="a-kpi">
                <span>Retorno</span>
                <b [class.pos]="ch.roiPct >= 0" [class.neg]="ch.roiPct < 0">
                  {{ signedPct(ch.roiPct) }}
                </b>
              </div>
              <div class="a-kpi">
                <span>Calibração</span>
                <b
                  [class.pos]="ch.brier !== null && ch.brier <= 0.25"
                  [class.neg]="ch.brier !== null && ch.brier > 0.25"
                >
                  {{ brier(ch.brier) }}
                </b>
              </div>
              <div class="a-kpi">
                <span>Queda máxima</span>
                <b class="neg">{{ pct(ch.drawdownPct) }}</b>
              </div>
              <div class="a-kpi">
                <span>Encerradas</span>
                <b>{{ num(ch.settled) }}</b>
              </div>
            </div>
            <div class="a-champ-foot">
              <span>
                {{ ch.readiness.ready ? 'Critérios mínimos atingidos.' : 'Ainda não atinge todos os critérios.' }}
                Tudo simulado; nenhuma ordem real é enviada. O saldo exibido é simulado: não é dinheiro disponível nem garantia de ganho real.
              </span>
              <span style="display:flex;gap:12px;align-items:center">
                <button
                  type="button"
                  class="a-link"
                  [disabled]="exportingId() === ch.id"
                  (click)="exportAsProfile(ch)"
                  title="Cria ou atualiza um perfil de agente em Prompts com a tese e a config desta estratégia"
                >
                  {{ exportingId() === ch.id ? 'exportando…' : 'exportar como perfil →' }}
                </button>
                <button type="button" class="a-link" (click)="selectAgent(ch)">ver detalhes →</button>
                <a class="a-link" [routerLink]="['/app/prompts']">perfis de agente →</a>
              </span>
            </div>
          </div>

          <div class="a-check-panel">
            <div class="a-mini-label">
              <span>Critérios para avançar</span>
              <em>meta</em>
            </div>
            @for (c of ch.readiness.checks; track c.key) {
              <div class="a-check" [class.ok]="c.ok" [class.off]="!c.ok">
                <i>{{ c.ok ? '✓' : '✗' }}</i>
                <span [title]="checkLabel(c.label)">{{ checkLabel(c.label) }}</span>
                <b>{{ c.key === 'sample' ? num(ch.settled) : c.value }}</b>
                <em>{{ c.target }}</em>
              </div>
            } @empty {
              <div class="a-empty">sem critérios registrados.</div>
            }
          </div>
        </section>
      } @else {
        <section class="a-champ">
          <div>
            <div class="a-champ-top">
              <span class="a-eyebrow">MELHOR ESTRATÉGIA · —</span>
              <span class="a-ready warn">EM TESTES</span>
            </div>
            <h3 class="a-champ-name">
              {{ ranked().length ? 'Nenhuma estratégia se destacou ainda' : 'Nenhuma estratégia no laboratório' }}
            </h3>
            <p class="a-empty">
              @if (ranked().length) {
                Nenhuma estratégia atinge os critérios mínimos ainda. Tudo simulado; nenhuma ordem real é enviada.
              } @else {
                Crie a primeira estratégia simulada para começar o ranking. Tudo simulado; nenhuma ordem real é enviada.
              }
            </p>
            <button type="button" class="a-btn primary" (click)="openCreate()">
              <i class="pi pi-plus"></i>
              {{ ranked().length ? 'Nova estratégia' : 'Criar primeira estratégia' }}
            </button>
          </div>
          <div class="a-check-panel">
            <div class="a-mini-label"><span>Critérios para avançar</span><em>meta</em></div>
            <div class="a-empty">aguardando uma estratégia com amostra.</div>
          </div>
        </section>
      }

      <section class="a-panel">
        <header class="a-panel-head">
          <span class="idx">01</span>
          Ranking
          <span class="a-grow"></span>
          <label class="a-filter">
            <input type="checkbox" [(ngModel)]="showRetired" />
            Mostrar aposentadas
          </label>
          <button
            type="button"
            class="a-btn ghost"
            (click)="downloadRanking('csv')"
            title="Baixa o ranking com todas as estratégias e métricas (CSV, abre no Excel)"
          >
            <i class="pi pi-download"></i>
            CSV
          </button>
          <button
            type="button"
            class="a-btn ghost"
            (click)="downloadRanking('json')"
            title="Baixa o ranking com tese, config e critérios (JSON)"
          >
            <i class="pi pi-download"></i>
            JSON
          </button>
          <span class="a-hint">· Clique em uma estratégia para ver os detalhes</span>
        </header>
        @if (ranked().length) {
          <div class="a-table-wrap">
            <table class="a-table">
              <thead>
                <tr>
                  <th scope="col">#</th>
                  <th scope="col">Estratégia</th>
                  <th scope="col" title="Saldo simulado da estratégia">Saldo</th>
                  <th scope="col" title="Retorno sobre o saldo inicial">Retorno</th>
                  <th scope="col" title="Taxa de acerto nas operações encerradas">Acertos</th>
                  <th scope="col" title="Calibração: menor é melhor">Calibração</th>
                  <th scope="col" title="Queda máxima do saldo">Queda</th>
                  <th scope="col" title="Operações / encerradas">Operações</th>
                  <th scope="col" title="Pontuação do laboratório">Pontos</th>
                  <th scope="col">Situação</th>
                </tr>
              </thead>
              <tbody>
                @for (a of ranked(); track a.id; let i = $index) {
                  <tr
                    [class.champ]="championId() === a.id"
                    [class.sel]="selectedId() === a.id"
                    [class.retired]="a.status === 'RETIRED'"
                    tabindex="0"
                    [attr.aria-label]="'Abrir detalhe de ' + a.name"
                    (click)="selectAgent(a)"
                    (keydown.enter)="selectAgent(a)"
                  >
                    <td>{{ i + 1 }}</td>
                    <td>
                      <div class="a-name-cell">
                        <span class="a-name-main">
                          @if (championId() === a.id) {
                            <i class="pi pi-trophy a-crown" aria-hidden="true"></i>
                          }
                          {{ a.name }}
                        </span>
                        <span class="a-name-meta">
                          <span class="a-kind" [class.quant]="a.kind === 'quant'" [class.llm]="a.kind === 'llm'">
                            {{ kindLabel(a.kind) }}
                          </span>
                          <span class="a-gen">V{{ a.generation }}</span>
                          <span>·</span>
                          <span>{{ a.wins }} acertos / {{ a.losses }} erros</span>
                          @if ((a.recent?.settled ?? a.settled) < 15) {
                            <span class="a-gen">· amostra curta</span>
                          }
                        </span>
                      </div>
                    </td>
                    <td>{{ usd(a.equity) }}</td>
                    <td [class.pos]="a.roiPct >= 0" [class.neg]="a.roiPct < 0">
                      {{ signedPct(a.roiPct) }}
                    </td>
                    <td>{{ a.settled ? pct(a.winRatePct) : '—' }}</td>
                    <td
                      [class.pos]="a.brier !== null && a.brier <= 0.25"
                      [class.neg]="a.brier !== null && a.brier > 0.25"
                    >
                      {{ brier(a.brier) }}
                    </td>
                    <td class="neg">{{ pct(a.drawdownPct) }}</td>
                    <td>{{ num(a.trades) }} / {{ num(a.settled) }}</td>
                    <td>{{ num(a.score, 2) }}</td>
                    <td>
                      <span [class]="'a-status ' + statusClass(a.status)">
                        {{ statusLabel(a.status) }}
                      </span>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        } @else {
          <div class="a-empty">Nenhuma estratégia ainda. Use "Nova estratégia" para começar.</div>
        }
      </section>

      @if (selectedId()) {
        @if (detail(); as d) {
          <section class="a-detail" id="agent-detail">
            <header class="a-detail-head">
              <div>
                <div class="a-eyebrow">
                  ESTRATÉGIA SELECIONADA · {{ kindLabel(d.kind) }} · V{{ d.generation }}
                </div>
                <h3 class="a-detail-title">
                  {{ d.name }}
                  <span [class]="'a-status ' + statusClass(d.status)">{{ statusLabel(d.status) }}</span>
                  <span class="a-ready" [class.ok]="d.readiness.ready" [class.warn]="!d.readiness.ready">
                    {{ d.readiness.ready ? 'PRONTA PARA AVALIAÇÃO REAL' : 'EM TESTES' }}
                  </span>
                </h3>
                <div class="a-sub">
                  <span>criada {{ shortDate(d.createdAt) }}</span>
                  <span class="sep">/</span>
                  <span>última execução {{ d.lastRunAt ? shortDate(d.lastRunAt) : '—' }}</span>
                  <span class="sep">/</span>
                  <span>última decisão {{ d.lastDecisionAt ? shortDate(d.lastDecisionAt) : '—' }}</span>
                  <span class="sep">/</span>
                  <span>pontuação {{ num(d.score, 2) }}</span>
                </div>
              </div>
              <div class="a-detail-actions">
                <button
                  type="button"
                  class="a-btn ghost"
                  [disabled]="savingId() === d.id"
                  (click)="toggleStatus(d)"
                >
                  <i class="pi" [class.pi-pause]="d.status === 'ACTIVE'" [class.pi-play]="d.status !== 'ACTIVE'"></i>
                  {{ d.status === 'ACTIVE' ? 'Pausar' : 'Ativar' }}
                </button>
                <button
                  type="button"
                  class="a-btn danger"
                  [class.armed]="pendingRetire() === d.id"
                  [disabled]="savingId() === d.id || d.status === 'RETIRED'"
                  (click)="armRetire(d)"
                >
                  <i class="pi" [class.pi-trash]="pendingRetire() !== d.id" [class.pi-check]="pendingRetire() === d.id"></i>
                  {{ pendingRetire() === d.id ? 'Confirmar aposentadoria' : 'Aposentar' }}
                </button>
                <button
                  type="button"
                  class="a-btn ghost"
                  [disabled]="exportingId() === d.id"
                  (click)="exportAsProfile(d)"
                  title="Cria ou atualiza um perfil de agente em Prompts com a tese e a config desta estratégia"
                >
                  <i
                    class="pi"
                    [class.pi-upload]="!exportingId() || exportingId() !== d.id"
                    [class.pi-spinner]="exportingId() === d.id"
                    [class.pi-spin]="exportingId() === d.id"
                  ></i>
                  {{ exportingId() === d.id ? 'Exportando…' : 'Exportar como perfil' }}
                </button>
                <button
                  type="button"
                  class="a-btn ghost"
                  (click)="downloadAgentData(d.id, 'trades', 'csv')"
                  title="Baixa as operações desta estratégia (CSV, abre no Excel)"
                >
                  <i class="pi pi-download"></i>
                  Operações CSV
                </button>
                <button
                  type="button"
                  class="a-btn ghost"
                  (click)="downloadAgentData(d.id, 'all', 'json')"
                  title="Baixa estratégia, operações, evolução do saldo e decisões (JSON)"
                >
                  <i class="pi pi-download"></i>
                  JSON completo
                </button>
                <button type="button" class="a-btn ghost" (click)="closeDetail()">
                  <i class="pi pi-times"></i>
                  Fechar
                </button>
              </div>
            </header>

            <div class="a-detail-grid">
              <article class="a-panel">
                <header class="a-panel-head">
                  <span class="idx">02</span>
                  Como essa estratégia decide
                  <span class="a-grow"></span>
                  <span class="a-hint">simulado</span>
                </header>
                <pre class="a-prompt">{{ d.prompt || 'sem prompt registrado' }}</pre>
                <div class="a-cfgs">
                  @for (c of configChips(d); track c.label) {
                    <span class="a-cfg">{{ c.label }} <b>{{ c.value }}</b></span>
                  }
                </div>
              </article>

              <article class="a-panel">
                <header class="a-panel-head">
                  <span class="idx">03</span>
                  Evolução do saldo
                  <span class="a-grow"></span>
                  <span class="a-hint">
                    {{ snapshotCount() }} pontos
                    @if (!snapshotCount()) {
                      · linha inicial
                    }
                  </span>
                </header>
                <svg class="a-chart" viewBox="0 0 640 210" role="img" aria-label="Evolução do saldo da estratégia">
                  <defs>
                    <linearGradient id="a-eq-up" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stop-color="#25e08a" stop-opacity="0.26"></stop>
                      <stop offset="100%" stop-color="#25e08a" stop-opacity="0"></stop>
                    </linearGradient>
                    <linearGradient id="a-eq-down" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stop-color="#ff4d64" stop-opacity="0.24"></stop>
                      <stop offset="100%" stop-color="#ff4d64" stop-opacity="0"></stop>
                    </linearGradient>
                  </defs>
                  @for (tk of equityChart().ticks; track tk.y) {
                    <line class="gl" x1="46" [attr.y1]="tk.y" x2="626" [attr.y2]="tk.y"></line>
                    <text class="axis" x="42" [attr.y]="tk.y + 3" text-anchor="end">{{ tk.label }}</text>
                  }
                  <path
                    class="a-eq-area"
                    [attr.d]="equityChart().area"
                    [attr.fill]="equityChart().tone === 'pos' ? 'url(#a-eq-up)' : 'url(#a-eq-down)'"
                  ></path>
                  <path
                    class="a-eq-line"
                    [class.neg]="equityChart().tone === 'neg'"
                    [attr.d]="equityChart().path"
                  ></path>
                  <circle
                    class="a-dot"
                    [class.neg]="equityChart().tone === 'neg'"
                    [attr.cx]="equityChart().dotX"
                    [attr.cy]="equityChart().dotY"
                    r="3.2"
                  ></circle>
                  <text class="axis" x="46" y="202">{{ equityChart().start }}</text>
                  <text class="axis" x="626" y="202" text-anchor="end">{{ equityChart().end }}</text>
                </svg>
                <div class="a-chart-foot">
                  <span>saldo inicial <b>{{ usd(equityChart().first) }}</b></span>
                  <span>saldo atual <b>{{ usd(equityChart().last) }}</b></span>
                  <span>
                    variação
                    <b
                      [class.pos]="equityChart().tone === 'pos'"
                      [class.neg]="equityChart().tone === 'neg'"
                    >
                      {{ signedUsd(equityChart().last - equityChart().first) }}
                    </b>
                  </span>
                </div>
              </article>
            </div>

            <div class="a-detail-grid two">
              <article class="a-panel">
                <header class="a-panel-head">
                  <span class="idx">04</span>
                  Posições abertas
                  <span class="a-grow"></span>
                  <span class="a-hint">{{ d.openPositions.length }}</span>
                </header>
                @if (d.openPositions.length) {
                  <div class="a-pos-wrap">
                    <div class="a-pos head">
                      <span>Mercado</span>
                      <span>Lado</span>
                      <span class="num">Shares</span>
                      <span class="num">Preço médio</span>
                      <span class="num">Custo</span>
                      <span class="num">Probabilidade</span>
                    </div>
                    @for (p of d.openPositions; track $index) {
                      <div class="a-pos">
                        <span class="mkt" [title]="p.marketSlug">
                          {{ p.asset }} · {{ p.window }}
                          <small>{{ p.marketSlug }}</small>
                        </span>
                        <span>
                          <span
                            class="a-pill"
                            [class.up]="isUp(p.outcome)"
                            [class.down]="!isUp(p.outcome)"
                          >
                            {{ outcomeLabel(p.outcome) }} </span>
                        </span>
                        <span class="num">{{ num(p.shares, 2) }}</span>
                        <span class="num">{{ cents(p.avgPrice) }}</span>
                        <span class="num">{{ usd(p.costUsd) }}</span>
                        <span class="num">{{ p.fairPAtEntry === null ? '—' : ratioPct(p.fairPAtEntry) }}</span>
                      </div>
                    }
                  </div>
                } @else {
                  <div class="a-empty">nenhuma posição aberta neste momento.</div>
                }
              </article>

              <article class="a-panel">
                <header class="a-panel-head">
                  <span class="idx">05</span>
                  Resumo da estratégia
                  <span class="a-grow"></span>
                  <span class="a-hint">simulado</span>
                </header>
                <div class="a-kv"><span>Saldo inicial</span><b>{{ usd(d.initialBankroll) }}</b></div>
                <div class="a-kv"><span>Disponível</span><b>{{ usd(d.cash) }}</b></div>
                <div class="a-kv"><span>Em posições</span><b>{{ usd(d.openCostUsd) }}</b></div>
                <div class="a-kv">
                  <span>Lucro realizado</span>
                  <b [class.pos]="d.pnlUsd >= 0" [class.neg]="d.pnlUsd < 0">{{ signedUsd(d.pnlUsd) }}</b>
                </div>
                <div class="a-kv">
                  <span>Retorno</span>
                  <b [class.pos]="d.roiPct >= 0" [class.neg]="d.roiPct < 0">{{ signedPct(d.roiPct) }}</b>
                </div>
                <div class="a-kv">
                  <span>Acertos / erros</span><b>{{ num(d.wins) }} / {{ num(d.losses) }}</b>
                </div>
                <div class="a-kv"><span>Taxa de acerto</span><b>{{ d.settled ? pct(d.winRatePct) : '—' }}</b></div>
                @if (d.recent; as rec) {
                  <div class="a-kv">
                    <span>Últimas operações ({{ rec.settled }})</span>
                    <b>{{ rec.settled ? pct(rec.winRatePct) : '—' }} · {{ signedPct(rec.roiPct) }}</b>
                  </div>
                }
                <div class="a-kv">
                  <span>Calibração</span>
                  <b
                    [class.pos]="d.brier !== null && d.brier <= 0.25"
                    [class.neg]="d.brier !== null && d.brier > 0.25"
                  >
                    {{ brier(d.brier) }}
                  </b>
                </div>
                <div class="a-kv"><span>Queda máxima</span><b class="neg">{{ pct(d.drawdownPct) }}</b></div>
                <div class="a-kv"><span>Operações / encerradas</span><b>{{ num(d.trades) }} / {{ num(d.settled) }}</b></div>
              </article>
            </div>

            <article class="a-panel">
              <header class="a-panel-head">
                <span class="idx">06</span>
                Operações recentes
                <span class="a-grow"></span>
                <span class="a-hint">inclui encerramentos e lucro/prejuízo</span>
              </header>
              @if (recentTrades().length) {
                <div class="a-table-wrap">
                  <table class="a-table trades">
                    <thead>
                      <tr>
                        <th scope="col">Quando</th>
                        <th scope="col">Ativo / janela</th>
                        <th scope="col">Resultado</th>
                        <th scope="col">Lado</th>
                        <th scope="col">Cotas</th>
                        <th scope="col">Preço</th>
                        <th scope="col">Custo</th>
                        <th scope="col">Lucro</th>
                        <th scope="col">Probabilidade</th>
                        <th scope="col">Modelo</th>
                        <th scope="col">Estado</th>
                      </tr>
                    </thead>
                    <tbody>
                      @for (t of recentTrades(); track t.id) {
                        <tr>
                          <td>{{ shortDate(t.createdAt) }}</td>
                          <td>
                            <span [title]="t.marketSlug">{{ t.asset }} · {{ t.window }}</span>
                          </td>
                          <td>
                            <span class="a-pill" [class.up]="isUp(t.outcome)" [class.down]="!isUp(t.outcome)">
                              {{ outcomeLabel(t.outcome) }}
                            </span>
                          </td>
                          <td>{{ sideLabel(t.side) }}</td>
                          <td>{{ num(t.shares, 2) }}</td>
                          <td>{{ cents(t.price) }}</td>
                          <td>{{ t.costUsd === null ? '—' : usd(t.costUsd) }}</td>
                          <td [class.pos]="(t.pnlUsd ?? 0) >= 0" [class.neg]="(t.pnlUsd ?? 0) < 0">
                            {{ t.pnlUsd === null ? '—' : signedUsd(t.pnlUsd) }}
                          </td>
                          <td>{{ t.fairPAtEntry === null ? '—' : ratioPct(t.fairPAtEntry) }}</td>
                          <td>{{ t.model || '—' }}</td>
                          <td>
                            @if (isSettled(t)) {
                              <span class="a-set">ENCERRADA</span>
                              @if (t.resolvedUp !== null) {
                                <span class="a-pill" [class.up]="t.resolvedUp" [class.down]="!t.resolvedUp">
                                  {{ outcomeLabel(t.resolvedUp ? 'UP' : 'DOWN') }}
                                </span>
                              }
                            } @else {
                              <span class="a-open">ABERTA</span>
                            }
                          </td>
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>
              } @else {
                <div class="a-empty">nenhuma operação registrada para esta estratégia.</div>
              }
            </article>

            <article class="a-panel">
              <header class="a-panel-head">
                <span class="idx">07</span>
                {{ d.kind === 'llm' ? 'Decisões da IA' : 'Decisões da estratégia' }}
                <span class="a-grow"></span>
                <span class="a-hint">ação · confiança · motivo · resposta</span>
              </header>
              @if (recentDecisions().length) {
                @for (dec of recentDecisions(); track dec.id) {
                  <div class="a-dec">
                    <div class="a-dec-head">
                      <span [class]="'a-dec-action ' + decisionClass(dec.action)">{{ decisionLabel(dec.action) }}</span>
                      <b>{{ dec.asset }} · {{ dec.window }}</b>
                      <span>confiança {{ dec.confidence === null ? '—' : ratioPct(dec.confidence) }}</span>
                      <span>tamanho {{ dec.sizePct === null ? '—' : ratioPct(dec.sizePct) }}</span>
                      <span class="a-dec-meta">
                        v{{ dec.promptVersion }} · {{ num(dec.tokensIn) }}/{{ num(dec.tokensOut) }} tokens ·
                        {{ shortDate(dec.createdAt) }}
                      </span>
                    </div>
                    <p class="a-dec-reason">{{ dec.reason || 'sem justificativa registrada.' }}</p>
                    @if (dec.raw) {
                      <details class="a-dec-raw">
                        <summary>resposta original</summary>
                        <pre>{{ dec.raw }}</pre>
                      </details>
                    }
                  </div>
                }
              } @else {
                <div class="a-empty">nenhuma decisão registrada para esta estratégia.</div>
              }
            </article>
          </section>
        } @else {
          <section class="a-panel">
            <div class="a-empty">
              {{ detailLoading() ? 'carregando estratégia…' : 'detalhe indisponível no momento.' }}
            </div>
          </section>
        }
      }

      <div class="a-help-grid">
        <section class="a-help">
          <h3 class="a-help-title"><i class="pi pi-info-circle" aria-hidden="true"></i> Como funciona</h3>
          <div class="a-help-body">
            <p><b>1. Teste simulado.</b> Cada estratégia começa com mil dólares simulados.</p>
            <p><b>2. Ela decide sozinha.</b> Compra Alta/Baixa quando o preço do mercado está diferente da probabilidade estimada.</p>
            <p><b>3. O resultado é o que conta.</b> A operação fica até o mercado encerrar; acertos, lucro e queda entram no ranking.</p>
            <p><b>4. O teste termina sozinho.</b> Ele roda pelo tempo escolhido e para ao encontrar uma boa candidata ou quando o tempo acaba.</p>
          </div>
          <div class="a-glossary">
            <span><b>Acertos:</b> operações encerradas com lucro</span>
            <span><b>Retorno:</b> lucro sobre o saldo inicial</span>
            <span><b>Calibração:</b> erro da probabilidade estimada (menor é melhor)</span>
            <span><b>Queda máxima:</b> maior queda do saldo</span>
            <span><b>Pontos:</b> nota que combina retorno, acertos, calibração e risco</span>
            <span><b>Simulado:</b> nenhuma ordem real é enviada</span>
            <span><b>Amostra curta:</b> menos de 15 operações recentes; ainda não pode ser a melhor</span>
          </div>
        </section>

        <section class="a-help real" id="como-usar">
          <h3 class="a-help-title"><i class="pi pi-flag" aria-hidden="true"></i> Como usar de verdade</h3>
          <div class="a-real-body">
            <p><b>1. Espere o selo.</b> Só considere uma estratégia quando ela aparecer como <b>pronta para avaliação real</b>, com amostra e resultado consistentes.</p>
            <p><b>2. Comece pequeno.</b> Use um valor que você aceita perder. O objetivo é comparar o resultado real com o simulado, não acertar o próximo mercado.</p>
            <p><b>3. Execute você mesmo.</b> A plataforma não envia ordens. Você compra e vende manualmente na corretora e registra o que aconteceu.</p>
            <p><b>4. Resultado passado não é garantia.</b> O selo é um filtro de qualidade, não uma promessa de lucro. Mercado, liquidez e taxa mudam o resultado.</p>
            <p><b>5. Leve a tese ao agente.</b> O botão <b>Exportar como perfil</b> cria um candidato em <a class="a-launch-link" [routerLink]="['/app/prompts']">prompts do agente →</a> com a tese e a config da estratégia — a ativação continua manual, com avaliação.</p>
          </div>
        </section>
      </div>

      <footer class="a-foot">
        <span>
          Simulado. Nenhuma ordem real é enviada; o saldo exibido não é dinheiro disponível. A melhor estratégia é uma candidata para avaliação manual.
        </span>
        <span>ranking atualiza a cada 5s · detalhe a cada 8s · versão {{ generation() }}</span>
      </footer>
    </div>

    <p-dialog
      header="Nova estratégia"
      [visible]="dialogOpen()"
      (visibleChange)="dialogOpen.set($event)"
      [modal]="true"
      [style]="{ width: 'min(520px, 94vw)' }"
      styleClass="a-dialog"
    >
      <div class="a-field">
        <label for="agent-name">Nome (opcional)</label>
        <input
          id="agent-name"
          class="a-input"
          [(ngModel)]="newName"
          placeholder="Ex.: Edge Hunter #2"
          maxlength="80"
          autocomplete="off"
        />
      </div>

      <div class="a-field">
        <label>Tipo</label>
        <div class="a-kind-row">
          <button
            type="button"
            class="a-kind-btn"
            [class.on]="newKind === 'quant'"
            (click)="setNewKind('quant')"
          >
            Regras
          </button>
          <button
            type="button"
            class="a-kind-btn"
            [class.on]="newKind === 'llm'"
            (click)="setNewKind('llm')"
          >
            IA
          </button>
        </div>
      </div>

      <div class="a-field">
        <label for="agent-preset">Modelo base</label>
        <select id="agent-preset" class="a-input" [(ngModel)]="newPreset">
          @for (p of presetsForKind(); track p.id) {
            <option [value]="p.id">{{ p.name }}</option>
          }
        </select>
      </div>

      <div class="a-field">
        <label for="agent-bankroll">Saldo inicial (US$)</label>
        <input
          id="agent-bankroll"
          class="a-input"
          type="number"
          min="1"
          step="100"
          [(ngModel)]="newBankroll"
        />
      </div>

      <div class="a-dialog-hint">
        O modelo base define a tese e as regras iniciais. A estratégia usa apenas dinheiro simulado e pode ser pausada ou aposentada depois.
      </div>

      @if (createError()) {
        <div class="a-alert">{{ createError() }}</div>
      }

      <ng-template #footer>
        <button type="button" class="a-btn ghost" (click)="dialogOpen.set(false)">Cancelar</button>
        <button
          type="button"
          class="a-btn primary"
          [disabled]="creating() || !bankrollValid()"
          (click)="createAgent()"
        >
          <i
            class="pi"
            [class.pi-plus]="!creating()"
            [class.pi-spinner]="creating()"
            [class.pi-spin]="creating()"
          ></i>
          {{ creating() ? 'Criando…' : 'Criar estratégia' }}
        </button>
      </ng-template>
    </p-dialog>
  `,
})
export class PredictionAgentsComponent implements OnDestroy {
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly doc = inject(DOCUMENT);

  readonly overview = signal<AgentsOverview | null>(null);
  readonly detail = signal<AgentDetail | null>(null);
  readonly selectedId = signal<string | null>(null);
  readonly error = signal<string | null>(null);
  readonly actionError = signal<string | null>(null);
  readonly notice = signal<string | null>(null);
  readonly lastRun = signal<RunResult | null>(null);
  readonly tournament = signal<TournamentState | null>(null);
  readonly sessionStarting = signal(false);
  readonly sessionStopping = signal(false);
  durationMin = 5;
  readonly durationOptions = [1, 3, 5, 15, 30, 60, 120];
  autoLoop = true;
  maxGenerations = 3;
  showRetired = false;
  readonly maxGenerationOptions = [2, 3, 5];
  readonly syncing = signal(false);
  readonly running = signal(false);
  readonly evolving = signal(false);
  readonly creating = signal(false);
  readonly dialogOpen = signal(false);
  readonly detailLoading = signal(false);
  readonly savingId = signal<string | null>(null);
  readonly pendingRetire = signal<string | null>(null);
  readonly exportingId = signal<string | null>(null);
  readonly exported = signal<ExportResult | null>(null);
  readonly lastSync = signal<Date | null>(null);
  readonly createError = signal<string | null>(null);

  newName = '';
  newKind: AgentKind = 'quant';
  newPreset = PRESETS[0].id;
  newBankroll: number | null = 1000;

  readonly totals = computed(
    () => this.overview()?.totals ?? { agents: 0, active: 0, settled: 0, trades: 0 },
  );
  readonly generation = computed(() => this.overview()?.generation ?? 0);
  readonly champion = computed<AgentSummary | null>(() => this.overview()?.champion ?? null);
  readonly championId = computed(() => this.champion()?.id ?? null);
  readonly evolution = computed(() => this.overview()?.evolution ?? null);
  readonly ranked = computed<AgentSummary[]>(() => {
    const championId = this.championId();
    const all = this.overview()?.agents ?? [];
    const list = this.showRetired ? all : all.filter((agent) => agent.status !== 'RETIRED');
    return [...list].sort((a, b) => {
      const retired = Number(a.status === 'RETIRED') - Number(b.status === 'RETIRED');
      if (retired !== 0) return retired;
      if (a.id === championId) return -1;
      if (b.id === championId) return 1;
      return (
        (b.score ?? 0) - (a.score ?? 0) || (b.equity ?? 0) - (a.equity ?? 0)
      );
    });
  });
  readonly snapshotCount = computed(() => this.detail()?.snapshots.length ?? 0);
  readonly recentTrades = computed<AgentTradeView[]>(() =>
    [...(this.detail()?.tradeHistory ?? [])]
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .slice(0, 30),
  );
  readonly recentDecisions = computed<AgentDecisionView[]>(() =>
    [...(this.detail()?.decisions ?? [])]
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .slice(0, 20),
  );
  readonly syncLabel = computed(() => {
    const at = this.lastSync();
    if (!at) return '--:--:--';
    return at.toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  });

  readonly lastRunText = computed(() => {
    const r = this.lastRun();
    if (!r) return null;
    const reasons = Object.entries(r.skipReasons ?? {})
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([key, count]) => `${SKIP_LABELS[key] ?? key} ${this.num(count)}`)
      .join(' · ');
    return (
      `Último teste manual: ${this.num(r.ran)} estratégias · ${this.num(r.trades)} operações · ` +
      `${this.num(r.settled)} encerradas · ${this.num(r.skipped)} não entraram` +
      `${reasons ? ` (${reasons})` : ''}`
    );
  });

  readonly activeSession = computed<TournamentSession | null>(() => {
    const session = this.tournament()?.active;
    return session && session.status === 'RUNNING' ? session : null;
  });

  readonly lastSession = computed<TournamentSession | null>(() => {
    const state = this.tournament();
    return state?.active ?? state?.last ?? null;
  });

  readonly sessionRemaining = computed(() => {
    const session = this.activeSession();
    if (!session) return '';
    const ms = new Date(session.endsAt).getTime() - Date.now();
    const min = Math.max(0, Math.ceil(ms / 60_000));
    return min <= 1 ? 'menos de 1 min' : `${min} min`;
  });

  readonly sessionProgress = computed(() => {
    const session = this.activeSession();
    if (!session) return 0;
    const start = new Date(session.startedAt).getTime();
    const end = new Date(session.endsAt).getTime();
    const total = Math.max(1, end - start);
    return Math.min(100, Math.max(0, ((Date.now() - start) / total) * 100));
  });

  readonly equityChart = computed<EquityChart>(() => this.buildChart());

  private readonly arenaStyle: HTMLStyleElement;
  private readonly overviewTimer: ReturnType<typeof setInterval>;
  private readonly detailTimer: ReturnType<typeof setInterval>;
  private overviewSeq = 0;
  private detailSeq = 0;
  private retireTimer: ReturnType<typeof setTimeout> | null = null;
  private noticeTimer: ReturnType<typeof setTimeout> | null = null;

  private readonly f0 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
  private readonly f2 = new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  private readonly f3 = new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  });

  constructor() {
    // O CSS da arena é extenso; injetá-lo em runtime mantém o orçamento de
    // estilos por componente do build e sai do DOM junto com a página.
    this.arenaStyle = this.doc.createElement('style');
    this.arenaStyle.setAttribute('data-arena', 'prediction-agents');
    this.arenaStyle.textContent = ARENA_STYLES;
    this.doc.head.appendChild(this.arenaStyle);

    // Só consulta quando o workspace já foi resolvido. Sem isso a página
    // disparava /prediction/agents sem x-tenant-id e semeava o tenant Local.
    let lastTenantId: string | null = null;
    effect(() => {
      const tenantId = this.auth.tenantId();
      if (!tenantId || tenantId === lastTenantId) return;
      lastTenantId = tenantId;
      this.loadOverview(true);
      this.loadTournament();
    });

    this.overviewTimer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      this.loadOverview();
      this.loadTournament();
    }, 5000);
    this.detailTimer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      const id = this.selectedId();
      if (id) this.loadDetail(id, true);
    }, 8000);
  }

  ngOnDestroy(): void {
    clearInterval(this.overviewTimer);
    clearInterval(this.detailTimer);
    if (this.retireTimer) clearTimeout(this.retireTimer);
    if (this.noticeTimer) clearTimeout(this.noticeTimer);
    this.arenaStyle.remove();
  }

  // ————— Ações —————

  refresh(): void {
    this.loadOverview(true);
    const id = this.selectedId();
    if (id) this.loadDetail(id, true);
  }

  startSession(): void {
    if (!this.auth.tenantId() || this.sessionStarting()) return;
    this.sessionStarting.set(true);
    this.actionError.set(null);
    this.api
      .post<TournamentSession>('/prediction/tournament/start', {
        durationMin: Number(this.durationMin),
        autoLoop: this.autoLoop,
        maxGenerations: this.maxGenerations,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (session) => {
          this.sessionStarting.set(false);
          this.tournament.update((state) => ({
            active: session,
            last: state?.last ?? session,
          }));
          this.showNotice(
            `Teste iniciado por ${session.durationMin} min; para ao encontrar uma boa estratégia.`,
          );
          this.loadTournament();
          this.loadOverview();
        },
        error: (err: unknown) => {
          this.sessionStarting.set(false);
          this.actionError.set(
            this.messageOf(err, 'Não foi possível iniciar o teste automático.'),
          );
        },
      });
  }

  stopSession(): void {
    if (!this.auth.tenantId() || this.sessionStopping()) return;
    this.sessionStopping.set(true);
    this.actionError.set(null);
    this.api
      .post<TournamentSession>('/prediction/tournament/stop', {})
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (session) => {
          this.sessionStopping.set(false);
          this.tournament.update((state) => ({
            active: null,
            last: session ?? state?.last ?? null,
          }));
          this.showNotice('Teste interrompido manualmente.');
          this.loadTournament();
          this.loadOverview();
        },
        error: (err: unknown) => {
          this.sessionStopping.set(false);
          this.actionError.set(this.messageOf(err, 'Não foi possível parar o teste.'));
        },
      });
  }

  private loadTournament(): void {
    if (!this.auth.tenantId()) return;
    this.api
      .get<TournamentState>('/prediction/tournament/session')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (state) => this.tournament.set(state),
        error: () => {
          // A busca é complementar; uma falha aqui não derruba o leaderboard.
        },
      });
  }

  sessionTitle(session: TournamentSession): string {
    if (session.status === 'FOUND' && session.trades === 0) {
      return 'JÁ HAVIA UMA BOA CANDIDATA';
    }
    return this.sessionStatusLabel(session.status);
  }

  sessionStatusLabel(status: TournamentSession['status']): string {
    if (status === 'FOUND') return 'ESTRATÉGIA ENCONTRADA';
    if (status === 'EXPIRED') return 'TEMPO ENCERRADO';
    if (status === 'STOPPED') return 'TESTE PARADO';
    return 'EM ANDAMENTO';
  }

  foundKindLabel(kind: TournamentSession['foundKind']): string {
    if (kind === 'ready') return 'pronta para avaliação real';
    if (kind === 'promising') return 'boa candidata';
    return 'sem candidata';
  }

  reasonLabel(reason: string | null): string {
    if (reason === 'found') return 'critérios atingidos';
    if (reason === 'expired') return 'tempo esgotado';
    if (reason === 'manual') return 'parada manual';
    return reason || '—';
  }

  runCycle(): void {
    if (!this.auth.tenantId()) return;
    if (this.running()) return;
    this.running.set(true);
    this.actionError.set(null);
    this.api
      .post<RunResult>('/prediction/agents/run', {})
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (r) => {
          this.running.set(false);
          this.lastRun.set(r);
          const errors = this.errorList(r.errors);
          const firstError = errors.length ? ` · ${errors[0]}` : '';
          const head = r.ran || r.trades || r.settled ? 'Teste executado' : 'Teste sem execução';
          const reasons = Object.entries(r.skipReasons ?? {})
            .sort((a, b) => b[1] - a[1])
            .slice(0, 5)
            .map(([key, count]) => `${SKIP_LABELS[key] ?? key} ${this.num(count)}`)
            .join(' · ');
          this.showNotice(
            `${head}: ${this.num(r.ran)} estratégias · ${this.num(r.trades)} operações · ` +
              `${this.num(r.settled)} encerradas · ${this.num(r.skipped)} não entraram` +
              `${reasons ? ` (${reasons})` : ''} · ${errors.length} erro(s)${firstError}.`,
          );
          if (errors.length) this.actionError.set(errors.join(' · '));
          this.refresh();
        },
        error: (err: unknown) => {
          this.running.set(false);
          this.actionError.set(this.messageOf(err, 'Falha ao executar o teste das estratégias.'));
        },
      });
  }

  evolve(): void {
    if (!this.auth.tenantId()) return;
    if (this.evolving()) return;
    this.evolving.set(true);
    this.actionError.set(null);
    this.api
      .post<EvolveResult>('/prediction/agents/evolve', {})
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (r) => {
          this.evolving.set(false);
          if (r.skipped) {
            const why = typeof r.skipped === 'string' ? r.skipped : 'critérios de otimização não atingidos';
            this.showNotice(`Otimização ignorada: ${why}.`);
          } else {
            const created = this.listCount(r.created);
            const retired = this.listCount(r.retired);
            const champ = this.championName(r.champion);
            this.showNotice(
              `Rodada ${this.num(r.generation)}: ${this.num(created)} nova(s), ` +
                `${this.num(retired)} aposentada(s)${champ ? ` · destaque ${champ}` : ''}.`,
            );
          }
          this.refresh();
        },
        error: (err: unknown) => {
          this.evolving.set(false);
          this.actionError.set(this.messageOf(err, 'Falha ao gerar variações.'));
        },
      });
  }

  /** Exporta a estratégia como perfil de agente em /app/prompts (cria ou atualiza o candidato). */
  exportAsProfile(agent: AgentSummary): void {
    if (!this.auth.tenantId() || this.exportingId()) return;
    this.exportingId.set(agent.id);
    this.actionError.set(null);
    this.api
      .post<ExportResult>(`/prediction/agents/${agent.id}/export`, {})
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          this.exportingId.set(null);
          this.exported.set(result);
          this.showNotice(
            `Estratégia ${agent.name} exportada como perfil ${result.profileId} (v${result.version}).`,
          );
        },
        error: (err: unknown) => {
          this.exportingId.set(null);
          this.actionError.set(this.messageOf(err, 'Falha ao exportar a estratégia como perfil.'));
        },
      });
  }

  /** Baixa o ranking do laboratório (CSV abre no Excel; JSON traz tese e config). */
  downloadRanking(format: 'csv' | 'json'): void {
    if (!this.auth.tenantId()) return;
    this.downloadBlob(
      `/prediction/agents/export/ranking?format=${format}`,
      `lab-estrategias-ranking.${format}`,
    );
  }

  /** Baixa os dados de análise de uma estratégia (operações, evolução, decisões). */
  downloadAgentData(id: string, section: string, format: 'csv' | 'json'): void {
    if (!this.auth.tenantId()) return;
    this.downloadBlob(
      `/prediction/agents/${id}/export-data?section=${section}&format=${format}`,
      `lab-estrategia-${section}.${format}`,
    );
  }

  private downloadBlob(path: string, fallbackName: string): void {
    this.actionError.set(null);
    this.api
      .getBlob(path)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (blob) => {
          const url = URL.createObjectURL(blob);
          const link = this.doc.createElement('a');
          link.href = url;
          link.download = fallbackName;
          link.click();
          URL.revokeObjectURL(url);
          this.showNotice('Arquivo exportado para download.');
        },
        error: (err: unknown) => {
          this.actionError.set(this.messageOf(err, 'Falha ao exportar os dados.'));
        },
      });
  }

  openCreate(): void {    this.newName = '';
    this.newKind = 'quant';
    this.newPreset = PRESETS[0].id;
    this.newBankroll = 1000;
    this.createError.set(null);
    this.dialogOpen.set(true);
  }
  setNewKind(kind: AgentKind): void {
    if (this.newKind === kind) return;
    this.newKind = kind;
    const first = PRESETS.find((p) => p.kind === kind);
    if (first) this.newPreset = first.id;
  }

  presetsForKind(): readonly PresetOption[] {
    return PRESETS.filter((p) => p.kind === this.newKind);
  }

  bankrollValid(): boolean {
    const value = Number(this.newBankroll);
    return Number.isFinite(value) && value >= 1;
  }

  createAgent(): void {
    if (this.creating()) return;
    const bankroll = Number(this.newBankroll);
    if (!Number.isFinite(bankroll) || bankroll < 1) {
      this.createError.set('Informe um saldo inicial de pelo menos US$ 1,00.');
      return;
    }
    this.creating.set(true);
    this.createError.set(null);
    const name = this.newName.trim();
    this.api
      .post<AgentSummary>('/prediction/agents', {
        name: name || undefined,
        kind: this.newKind,
        presetId: this.newPreset,
        initialBankroll: Math.round(bankroll * 100) / 100,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (agent) => {
          this.creating.set(false);
          this.dialogOpen.set(false);
          this.showNotice(`Estratégia ${agent?.name || 'nova'} criada no modo simulado.`);
          this.loadOverview();
          if (agent?.id) this.selectAgent(agent);
        },
        error: (err: unknown) => {
          this.creating.set(false);
          this.createError.set(this.messageOf(err, 'Falha ao criar a estratégia.'));
        },
      });
  }

  toggleStatus(agent: AgentSummary, event?: Event): void {
    event?.stopPropagation();
    if (this.savingId()) return;
    const status: AgentStatus = agent.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE';
    this.savingId.set(agent.id);
    this.actionError.set(null);
    this.api
      .patch<AgentSummary>(`/prediction/agents/${encodeURIComponent(agent.id)}`, { status })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.savingId.set(null);
          this.showNotice(
            `${agent.name} ${status === 'ACTIVE' ? 'reativada' : 'pausada'} no laboratório.`,
          );
          this.refresh();
        },
        error: (err: unknown) => {
          this.savingId.set(null);
          this.actionError.set(this.messageOf(err, 'Falha ao atualizar a estratégia.'));
        },
      });
  }

  armRetire(agent: AgentSummary, event?: Event): void {
    event?.stopPropagation();
    if (this.savingId() === agent.id) return;
    if (this.pendingRetire() !== agent.id) {
      this.pendingRetire.set(agent.id);
      if (this.retireTimer) clearTimeout(this.retireTimer);
      this.retireTimer = setTimeout(() => {
        this.pendingRetire.set(null);
        this.retireTimer = null;
      }, 4000);
      return;
    }
    this.retireAgent(agent);
  }

  selectAgent(agent: AgentSummary): void {
    this.selectedId.set(agent.id);
    this.detail.set(null);
    this.detailLoading.set(true);
    this.loadDetail(agent.id);
    setTimeout(() => {
      const el = typeof document !== 'undefined' ? document.getElementById('agent-detail') : null;
      el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 80);
  }

  closeDetail(): void {
    this.detailSeq++;
    this.selectedId.set(null);
    this.detail.set(null);
    this.detailLoading.set(false);
  }

  clearNotice(): void {
    this.notice.set(null);
    if (this.noticeTimer) {
      clearTimeout(this.noticeTimer);
      this.noticeTimer = null;
    }
  }

  private retireAgent(agent: AgentSummary): void {
    this.savingId.set(agent.id);
    this.actionError.set(null);
    this.api
      .delete<AgentSummary>(`/prediction/agents/${encodeURIComponent(agent.id)}`)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (retired) => {
          this.savingId.set(null);
          this.pendingRetire.set(null);
          if (this.retireTimer) {
            clearTimeout(this.retireTimer);
            this.retireTimer = null;
          }
          this.showNotice(`Estratégia ${retired?.name || agent.name} aposentada do laboratório.`);
          if (this.selectedId() === agent.id) this.closeDetail();
          this.refresh();
        },
        error: (err: unknown) => {
          this.savingId.set(null);
          this.actionError.set(this.messageOf(err, 'Falha ao aposentar a estratégia.'));
        },
      });
  }

  private showNotice(text: string): void {
    this.notice.set(text);
    if (this.noticeTimer) clearTimeout(this.noticeTimer);
    this.noticeTimer = setTimeout(() => {
      this.notice.set(null);
      this.noticeTimer = null;
    }, 8000);
  }

  // ————— Carga e polling —————

  private loadOverview(manual = false): void {
    if (!this.auth.tenantId()) return;
    if (manual) this.syncing.set(true);
    const seq = ++this.overviewSeq;
    this.api
      .get<AgentsOverview>('/prediction/agents')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data) => {
          if (seq !== this.overviewSeq) return;
          this.overview.set(data);
          this.error.set(null);
          this.syncing.set(false);
          this.lastSync.set(new Date());
        },
        error: (err: unknown) => {
          if (seq !== this.overviewSeq) return;
          this.syncing.set(false);
          this.error.set(
            this.messageOf(err, 'Laboratório indisponível. Verifique se a API está ativa.'),
          );
        },
      });
  }

  private loadDetail(id: string, silent = false): void {
    if (!this.auth.tenantId()) return;
    const seq = ++this.detailSeq;
    if (!silent) this.detailLoading.set(true);
    this.api
      .get<AgentDetail>(`/prediction/agents/${encodeURIComponent(id)}`)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data) => {
          if (seq !== this.detailSeq || this.selectedId() !== id) return;
          this.detail.set(data);
          this.detailLoading.set(false);
        },
        error: (err: unknown) => {
          if (seq !== this.detailSeq) return;
          this.detailLoading.set(false);
          if (this.statusOf(err) === 404) {
            this.actionError.set('Estratégia não encontrada; a seleção foi fechada.');
            this.closeDetail();
            return;
          }
          if (!silent) {
            this.actionError.set(this.messageOf(err, 'Falha ao carregar o detalhe da estratégia.'));
          }
        },
      });
  }

  private statusOf(err: unknown): number | null {
    const status = (err as { status?: number } | null)?.status;
    return typeof status === 'number' ? status : null;
  }

  private messageOf(err: unknown, fallback?: string): string {
    const e = err as { error?: { message?: string | string[] }; message?: string } | null;
    const raw = e?.error?.message;
    const text = Array.isArray(raw) ? raw.join(' ') : raw;
    return text || e?.message || fallback || 'Falha ao falar com o laboratório de estratégias.';
  }

  /** Aceita lista de erros, contagem ou string única no resumo do run. */
  private errorList(value: unknown): string[] {
    if (Array.isArray(value)) return value.map((item) => String(item)).filter(Boolean);
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
      return [`${value} erro(s)`];
    }
    if (typeof value === 'string' && value.trim()) return [value];
    return [];
  }

  /** Aceita número ou lista de nomes nas contagens de criação/retirada. */
  private listCount(value: unknown): number {
    if (Array.isArray(value)) return value.length;
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    return 0;
  }

  /** O campeão da evolução pode vir como nome ou como resumo do agente. */
  private championName(value: unknown): string | null {
    if (typeof value === 'string') return value || null;
    if (value && typeof value === 'object' && 'name' in value) {
      const name = (value as { name?: unknown }).name;
      return typeof name === 'string' ? name : null;
    }
    return null;
  }

  // ————— Gráfico —————

  private buildChart(): EquityChart {
    const d = this.detail();
    const snaps = [...(d?.snapshots ?? [])].sort(
      (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt),
    );
    const values = snaps.length
      ? snaps.map((s) => s.equity ?? 0)
      : [d?.equity ?? d?.initialBankroll ?? 0];

    const W = 640;
    const H = 210;
    const padL = 46;
    const padR = 14;
    const padT = 14;
    const padB = 30;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const min = Math.min(...values);
    const max = Math.max(...values);
    const flat = max - min < 0.01;
    const span = flat ? 1 : max - min;
    const xOf = (i: number) =>
      values.length === 1 ? padL : padL + (i / (values.length - 1)) * plotW;
    const yOf = (v: number) =>
      flat ? padT + plotH / 2 : padT + (1 - (v - min) / span) * plotH;

    const pts = values.map((v, i) => ({ x: xOf(i), y: yOf(v), v }));
    if (pts.length === 1) pts.push({ ...pts[0], x: W - padR });

    const line = pts
      .map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
      .join(' ');
    const firstPt = pts[0];
    const lastPt = pts[pts.length - 1];
    const area = `${line} L${lastPt.x.toFixed(1)},${(H - padB).toFixed(1)} ` +
      `L${firstPt.x.toFixed(1)},${(H - padB).toFixed(1)} Z`;

    const digits = max - min < 10 ? 2 : 0;
    const ticks: ChartTick[] = flat
      ? []
      : [
          { y: padT, label: this.num(max, digits) },
          { y: padT + plotH / 2, label: this.num((max + min) / 2, digits) },
          { y: padT + plotH, label: this.num(min, digits) },
        ];

    const start = snaps.length ? this.dayMonth(snaps[0].createdAt) : 'início';
    const end = snaps.length ? this.dayMonth(snaps[snaps.length - 1].createdAt) : 'agora';
    const tone: 'pos' | 'neg' =
      values.length > 1
        ? lastPt.v < firstPt.v
          ? 'neg'
          : 'pos'
        : (d?.pnlUsd ?? 0) < 0
          ? 'neg'
          : 'pos';

    return {
      path: line,
      area,
      tone,
      ticks,
      dotX: lastPt.x,
      dotY: lastPt.y,
      first: values[0],
      last: values[values.length - 1],
      start,
      end,
      flat,
    };
  }

  // ————— Formatação —————

  num(value: number | null | undefined, digits = 0): string {
    const n = value ?? 0;
    if (digits <= 0) return this.f0.format(n);
    if (digits >= 3) return this.f3.format(n);
    return this.f2.format(n);
  }

  usd(value: number | null | undefined): string {
    const n = value ?? 0;
    return `${n < 0 ? '−' : ''}US$ ${this.f2.format(Math.abs(n))}`;
  }

  signedUsd(value: number | null | undefined): string {
    const n = value ?? 0;
    return `${n < 0 ? '−' : '+'}US$ ${this.f2.format(Math.abs(n))}`;
  }

  pct(value: number | null | undefined): string {
    return `${this.f2.format(value ?? 0)}%`;
  }

  signedPct(value: number | null | undefined): string {
    const n = value ?? 0;
    const sign = n > 0 ? '+' : n < 0 ? '−' : '';
    return `${sign}${this.f2.format(Math.abs(n))}%`;
  }

  ratioPct(value: number | null | undefined): string {
    const n = value ?? 0;
    return this.pct(Math.abs(n) <= 1.05 ? n * 100 : n);
  }

  brier(value: number | null | undefined): string {
    return value === null || value === undefined ? '—' : this.f3.format(value);
  }

  cents(value: number | null | undefined): string {
    const n = value ?? 0;
    return `${this.f2.format(Math.abs(n) <= 1.5 ? n * 100 : n)}¢`;
  }

  shortDate(iso: string | null | undefined): string {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  dayMonth(iso: string | null | undefined): string {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
  }

  statusLabel(status: AgentStatus): string {
    if (status === 'ACTIVE') return 'EM TESTE';
    if (status === 'PAUSED') return 'PAUSADA';
    return 'APOSENTADA';
  }

  kindLabel(kind: AgentKind): string {
    return kind === 'quant' ? 'REGRAS' : 'IA';
  }

  readinessGap(agent: AgentSummary): string {
    const missingSample = Math.max(0, 50 - agent.settled);
    if (missingSample > 0) {
      return `Faltam ${this.num(missingSample)} operações encerradas`;
    }
    const missing = agent.readiness.checks.filter((check) => !check.ok).length;
    return missing === 1 ? 'Falta 1 critério' : `Faltam ${this.num(missing)} critérios`;
  }

  checkLabel(label: string): string {
    const labels: Record<string, string> = {
      Amostra: 'Operações encerradas',
      ROI: 'Retorno',
      Brier: 'Calibração',
      Drawdown: 'Queda máxima',
      'Win rate': 'Acertos',
      Recente: 'Últimas operações',
    };
    return labels[label] ?? label;
  }

  outcomeLabel(outcome: string | null | undefined): string {
    return (outcome ?? '').toUpperCase() === 'DOWN' ? 'BAIXA' : 'ALTA';
  }

  sideLabel(side: string | null | undefined): string {
    const value = (side ?? '').toUpperCase();
    if (value === 'BUY') return 'COMPRA';
    if (value === 'SELL') return 'VENDA';
    if (value === 'SETTLE') return 'ENCERRAMENTO';
    return side || '—';
  }

  decisionLabel(action: string | null | undefined): string {
    const value = (action ?? '').toUpperCase();
    if (value === 'BUY_UP') return 'COMPRAR ALTA';
    if (value === 'BUY_DOWN') return 'COMPRAR BAIXA';
    if (value === 'HOLD') return 'AGUARDAR';
    return action || '—';
  }

  statusClass(status: AgentStatus): string {
    return status.toLowerCase();
  }

  isUp(outcome: string | null | undefined): boolean {
    return (outcome ?? '').toUpperCase().includes('UP');
  }

  isSettled(trade: AgentTradeView): boolean {
    return (
      !!trade.settledAt || (trade.pnlUsd !== null && trade.pnlUsd !== undefined)
    );
  }

  decisionClass(action: string | null | undefined): string {
    const a = (action ?? '').toUpperCase();
    if (a.includes('BUY_UP') || a === 'UP') return 'buy-up';
    if (a.includes('BUY_DOWN') || a === 'DOWN') return 'buy-down';
    return '';
  }

  configChips(agent: AgentSummary): ConfigChip[] {
    const c = agent.config ?? {};
    const chips: ConfigChip[] = [
      {
        label: 'vantagem mín.',
        value: c.edgeThreshold == null ? '—' : this.cents(c.edgeThreshold),
      },
      {
        label: 'custos',
        value: c.feeBuffer == null ? '—' : this.cents(c.feeBuffer),
      },
      { label: 'vantagem máx.', value: c.maxEdge == null ? '—' : this.cents(c.maxEdge) },
      { label: 'ajuste mercado', value: c.probShrink == null ? '—' : this.num(c.probShrink, 2) },
      { label: 'exig. ALTA', value: c.upEdgePenalty ? this.cents(c.upEdgePenalty) : '—' },
      { label: 'exig. BAIXA', value: c.downEdgePenalty ? this.cents(c.downEdgePenalty) : '—' },
      { label: 'máx. cotas', value: c.maxShares == null ? '—' : this.num(c.maxShares) },
      { label: 'risco', value: c.riskPct == null ? '—' : this.pct(c.riskPct) },
      {
        label: 'ativos',
        value: c.assets && c.assets.length ? c.assets.join('·') : 'todos',
      },
      {
        label: 'janelas',
        value: c.windows && c.windows.length ? c.windows.join('·') : 'todas',
      },
      {
        label: 'confiança mín.',
        value: c.minConfidence == null ? '—' : this.ratioPct(c.minConfidence),
      },
    ];
    if (c.contrarian) chips.push({ label: 'modo', value: 'contrária' });
    return chips;
  }
}
