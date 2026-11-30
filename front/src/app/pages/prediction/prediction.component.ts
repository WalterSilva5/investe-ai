import { CommonModule, DOCUMENT } from '@angular/common';
import { Component, DestroyRef, OnDestroy, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ApiService } from '../../core/api.service';

interface DeskSide {
  price: number;
  fairP: number;
  edge: number;
  zScore: number;
}

interface DeskMarket {
  asset: string;
  window: string;
  eventTitle: string;
  endDate: string;
  secondsLeft: number;
  bookStatus: string;
  model?: 'har' | 'fallback' | string;
  fairP?: number;
  up: DeskSide;
  down: DeskSide;
  volume: number | null;
  liquidity: number | null;
}

interface DeskFeedItem {
  at: string;
  kind: string;
  text: string;
}

interface DeskWallet {
  pnlAllTime: number;
  avgTrade: number;
  medianTrade: number;
  tradesPerHour: number;
  winRatePct: number;
  avgHoldSeconds: number;
  active: boolean;
}

interface DeskInventory {
  upShares: number;
  downShares: number;
  matchedShares: number;
  matchedPct: number;
  netDirectionalUsd: number;
  sideRatioPct: number;
  maxResidualUsd: number;
  directionalRemainderPct: number;
  cheapSetPrice: number | null;
}

interface DeskPayoff {
  ifUpUsd: number;
  ifDownUsd: number;
}

interface DeskOpportunity {
  label: string;
  value: string | number;
}

interface AskLevel {
  price: number;
  size: number;
}

interface AskCurve {
  outcome: string;
  levels: AskLevel[];
  buckets: { early: number; mid: number; late: number };
  betterFill: { shares: number; avgPrice: number; impactPct: number } | null;
}

interface PhasePoint {
  asset: string;
  x: number;
  y: number;
  size: number;
}

interface DeskPhase {
  points: PhasePoint[];
  netDirectionalValue: number;
  maxResidualUsd: number;
}

interface DeskStrategy {
  name: string;
  mode: string;
  auto: boolean;
}

interface DeskResponse {
  asset: string;
  window: string;
  asOf: string;
  strategy: DeskStrategy;
  market: DeskMarket | null;
  feed: DeskFeedItem[];
  wallet: DeskWallet;
  inventory: DeskInventory;
  payoff: DeskPayoff;
  opportunities: DeskOpportunity[];
  askCurve: AskCurve | null;
  phase: DeskPhase;
}

interface CalibrationBucket {
  range?: string;
  label?: string;
  n: number;
  avgP: number | null;
  winRate: number | null;
}

interface TuneConfig {
  edgeThreshold: number;
  feeBuffer: number;
  maxShares: number;
  sizeStep: number;
  hedgeRatio: number;
}

interface TuneChange {
  param: string;
  from: string | number;
  to: string | number;
  reason: string;
}

interface LastTune {
  kind?: string;
  createdAt: string;
  changes: TuneChange[];
  metrics: unknown;
}

interface Calibration {
  n: number;
  brier: number | null;
  brierBaseline: number;
  gap: number | null;
  realizedEdgePerContract: number | null;
  modeledEdgePerContract: number | null;
  buckets: CalibrationBucket[];
  configAtual: TuneConfig;
  lastTune: LastTune | null;
}

interface PhaseDot {
  asset: string;
  cx: number;
  cy: number;
  r: number;
  color: string;
}

const DESK_STYLES = `
      app-prediction {
        display: block;
      }

      .sr-only {
        position: absolute;
        width: 1px;
        height: 1px;
        overflow: hidden;
        clip: rect(0, 0, 0, 0);
        white-space: nowrap;
      }

      .desk {
        --d-bg: #0a0e14;
        --d-border: #1b2534;
        --d-text: #dbe6f5;
        --d-muted: #6b7c93;
        --d-green: #25e08a;
        --d-red: #ff4d64;
        --d-cyan: #4dd8ff;
        --d-amber: #ffb020;
        --mono: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
        position: relative;
        overflow: hidden;
        padding: 16px 18px;
        border: 1px solid var(--d-border);
        border-radius: 14px;
        background:
          radial-gradient(1100px 480px at 12% -18%, rgba(20, 54, 70, 0.55) 0%, transparent 62%),
          radial-gradient(900px 420px at 92% -10%, rgba(52, 34, 79, 0.45) 0%, transparent 58%),
          var(--d-bg);
        color: var(--d-text);
        font-family: Inter, 'Segoe UI', system-ui, sans-serif;
        font-size: 12px;
      }

      .desk::before {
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

      .desk-head,
      .tape,
      .desk-grid,
      .calib-panel,
      .phase-panel,
      .desk-foot {
        position: relative;
        z-index: 1;
      }

      .desk-head {
        display: flex;
        flex-wrap: wrap;
        align-items: flex-end;
        justify-content: space-between;
        gap: 14px 24px;
        padding-bottom: 12px;
        border-bottom: 1px solid var(--d-border);
      }

      .title-row {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px 10px;
      }

      .kicker {
        margin: 0 6px 0 0;
        font-family: var(--mono);
        font-size: clamp(17px, 2.1vw, 23px);
        font-weight: 800;
        letter-spacing: 0.13em;
        color: #ffffff;
        text-shadow: 0 0 22px rgba(37, 224, 138, 0.28);
      }

      .kicker::before {
        content: '';
        display: inline-block;
        width: 4px;
        height: 16px;
        margin-right: 9px;
        vertical-align: -2px;
        border-radius: 1px;
        background: var(--d-green);
        box-shadow: 0 0 12px rgba(37, 224, 138, 0.8);
      }

      .badge-row {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 5px 7px;
        margin-top: 8px;
      }

      .tag {
        padding: 3px 6px;
        border: 1px solid var(--d-border);
        border-radius: 3px;
        color: var(--d-muted);
        font-family: var(--mono);
        font-size: 9.5px;
        font-weight: 700;
        letter-spacing: 0.12em;
        text-transform: uppercase;
        white-space: nowrap;
      }

      .tag.stack {
        color: var(--d-green);
        border-color: rgba(37, 224, 138, 0.35);
        background: rgba(37, 224, 138, 0.06);
      }

      .tag.paper {
        color: var(--d-amber);
        border-color: rgba(255, 176, 32, 0.4);
        background: rgba(255, 176, 32, 0.07);
      }

      .tag.auto {
        color: #8fa6c4;
      }

      .live {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-family: var(--mono);
        font-size: 9.5px;
        font-weight: 800;
        letter-spacing: 0.16em;
        color: var(--d-green);
      }

      .live i {
        width: 7px;
        height: 7px;
        border-radius: 50%;
        background: var(--d-green);
        box-shadow: 0 0 10px var(--d-green);
        animation: pd-pulse 1.6s ease-in-out infinite;
      }

      .live.warn {
        color: var(--d-red);
      }

      .live.warn i {
        background: var(--d-red);
        box-shadow: 0 0 10px var(--d-red);
      }

      .head-sub {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 6px;
        margin-top: 7px;
        color: var(--d-muted);
        font-family: var(--mono);
        font-size: 10.5px;
        letter-spacing: 0.04em;
      }

      .head-sub .sep {
        color: #33445c;
      }

      .head-sub .strategy {
        color: #8fa6c4;
        text-transform: uppercase;
      }

      .controls {
        display: flex;
        flex-wrap: wrap;
        align-items: flex-end;
        gap: 12px 16px;
      }

      .ctrl-block {
        display: flex;
        flex-direction: column;
        gap: 5px;
      }

      .ctrl-block.actions {
        flex-direction: row;
        align-items: center;
        gap: 8px;
      }

      .ctrl-label {
        color: var(--d-muted);
        font-family: var(--mono);
        font-size: 9px;
        font-weight: 700;
        letter-spacing: 0.18em;
        text-transform: uppercase;
      }

      .dchips {
        display: flex;
        gap: 4px;
        flex-wrap: wrap;
      }

      .dchip {
        padding: 5px 9px;
        border: 1px solid var(--d-border);
        border-radius: 4px;
        background: rgba(13, 19, 28, 0.7);
        color: var(--d-muted);
        font-family: var(--mono);
        font-size: 10.5px;
        font-weight: 700;
        letter-spacing: 0.08em;
        cursor: pointer;
      }

      .dchip:hover {
        color: var(--d-text);
        border-color: #33475f;
      }

      .dchip.on {
        color: #04140b;
        background: var(--d-green);
        border-color: var(--d-green);
        box-shadow: 0 0 14px rgba(37, 224, 138, 0.35);
      }

      .act {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 7px 11px;
        border: 1px solid var(--d-border);
        border-radius: 4px;
        background: transparent;
        color: var(--d-text);
        font-family: var(--mono);
        font-size: 10px;
        font-weight: 700;
        letter-spacing: 0.08em;
        text-transform: uppercase;
        cursor: pointer;
      }

      .act .pi {
        font-size: 11px;
      }

      .act.primary {
        color: #04140b;
        background: var(--d-green);
        border-color: var(--d-green);
        box-shadow: 0 0 16px rgba(37, 224, 138, 0.28);
      }

      .act.ghost:hover {
        color: var(--d-green);
        border-color: var(--d-green);
      }

      .act:disabled {
        opacity: 0.5;
        cursor: not-allowed;
      }

      .alert {
        position: relative;
        z-index: 1;
        margin-top: 12px;
        padding: 8px 10px;
        border: 1px solid rgba(255, 77, 100, 0.35);
        border-radius: 4px;
        background: rgba(255, 77, 100, 0.07);
        color: #ff8a99;
        font-family: var(--mono);
        font-size: 11.5px;
      }

      .tape {
        overflow: hidden;
        margin-top: 12px;
        border: 1px solid var(--d-border);
        border-radius: 5px;
        background: #070b11;
      }

      .tape-track {
        display: flex;
        width: max-content;
        animation: pd-tape 60s linear infinite;
        will-change: transform;
      }

      .tape:hover .tape-track {
        animation-play-state: paused;
      }

      .tape-set {
        display: flex;
        flex: 0 0 auto;
        gap: 30px;
        padding: 7px 30px 7px 0;
      }

      .tape-item {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        white-space: nowrap;
        font-family: var(--mono);
        font-size: 10.5px;
        color: #9fb0c6;
      }

      .tape-item b {
        font-size: 9.5px;
        font-weight: 800;
        letter-spacing: 0.12em;
        color: #7d8fa6;
      }

      .tape-item em {
        color: #46586f;
        font-style: normal;
        font-size: 9.5px;
      }

      .tape-item::after {
        content: '◆';
        margin-left: 22px;
        color: #223044;
        font-size: 7px;
      }

      .tape-item[data-tone='pos'] b {
        color: var(--d-green);
      }

      .tape-item[data-tone='neg'] b {
        color: var(--d-red);
      }

      .tape-item[data-tone='info'] b {
        color: var(--d-cyan);
      }

      .tape-item[data-tone='warn'] b {
        color: var(--d-amber);
      }

      .tape-empty {
        padding: 7px 12px;
        color: #46586f;
        font-family: var(--mono);
        font-size: 10.5px;
        letter-spacing: 0.08em;
      }

      .desk-grid {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 12px;
        margin-top: 12px;
      }

      .panel {
        position: relative;
        min-width: 0;
        padding: 11px 13px 12px;
        border: 1px solid var(--d-border);
        border-radius: 7px;
        background: linear-gradient(180deg, rgba(18, 26, 38, 0.94), rgba(9, 14, 21, 0.94));
        box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.025);
        overflow: hidden;
      }

      .panel::before {
        content: '';
        position: absolute;
        top: 0;
        left: 0;
        width: 30px;
        height: 2px;
        background: var(--d-green);
        opacity: 0.65;
      }

      .panel-head {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 7px;
        margin-bottom: 9px;
        color: var(--d-muted);
        font-family: var(--mono);
        font-size: 9.5px;
        font-weight: 700;
        letter-spacing: 0.16em;
        text-transform: uppercase;
      }

      .panel-head .idx {
        color: var(--d-green);
        opacity: 0.75;
        letter-spacing: 0.08em;
      }

      .grow {
        flex: 1;
      }

      .micro {
        margin-bottom: 8px;
        color: #4f6076;
        font-family: var(--mono);
        font-size: 9.5px;
        letter-spacing: 0.08em;
        text-transform: uppercase;
      }

      .big {
        font-family: var(--mono);
        font-size: clamp(27px, 3.2vw, 38px);
        font-weight: 800;
        letter-spacing: -0.02em;
        line-height: 1.1;
      }

      .pos {
        color: var(--d-green);
      }

      .neg {
        color: var(--d-red);
      }

      .big.pos {
        text-shadow: 0 0 24px rgba(37, 224, 138, 0.3);
      }

      .big.neg {
        text-shadow: 0 0 24px rgba(255, 77, 100, 0.3);
      }

      .kv {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: 10px;
        padding: 5px 0;
        border-bottom: 1px dashed rgba(148, 163, 184, 0.12);
      }

      .kv:last-child {
        border-bottom: 0;
      }

      .kv > span {
        color: var(--d-muted);
        font-family: var(--mono);
        font-size: 9.5px;
        letter-spacing: 0.09em;
        text-transform: uppercase;
      }

      .kv > b {
        color: var(--d-text);
        font-family: var(--mono);
        font-size: 12px;
        font-weight: 700;
        white-space: nowrap;
      }

      .meter {
        height: 4px;
        margin-top: 8px;
        border-radius: 2px;
        background: #18212e;
        overflow: hidden;
      }

      .meter > i {
        display: block;
        height: 100%;
        border-radius: 2px;
        background: linear-gradient(90deg, #138a55, var(--d-green));
      }

      .meter.clock-meter {
        margin-top: 5px;
      }

      .meter > i.danger {
        background: linear-gradient(90deg, #9e1f31, var(--d-red));
      }

      .meter-cap {
        display: flex;
        justify-content: space-between;
        margin-top: 3px;
        color: #3d4d61;
        font-family: var(--mono);
        font-size: 8.5px;
      }

      .state {
        padding: 2px 5px;
        border: 1px solid var(--d-border);
        border-radius: 3px;
        color: #8296ad;
        font-size: 8.5px;
        letter-spacing: 0.1em;
      }

      .state.on {
        color: var(--d-green);
        border-color: rgba(37, 224, 138, 0.35);
        background: rgba(37, 224, 138, 0.06);
      }

      .state.down {
        color: var(--d-red);
        border-color: rgba(255, 77, 100, 0.35);
        background: rgba(255, 77, 100, 0.06);
      }

      .state.model {
        color: var(--d-cyan);
        border-color: rgba(77, 216, 255, 0.32);
        background: rgba(77, 216, 255, 0.05);
      }

      .state.model.fallback {
        color: #5d6f87;
        border-color: #24314d;
        background: transparent;
      }

      .mkt-title {
        display: -webkit-box;
        overflow: hidden;
        margin-bottom: 3px;
        color: var(--d-text);
        font-size: 12.5px;
        font-weight: 600;
        line-height: 1.35;
        -webkit-box-orient: vertical;
        -webkit-line-clamp: 2;
      }

      .clock-row {
        display: flex;
        align-items: flex-end;
        justify-content: space-between;
        gap: 10px;
        margin-top: 7px;
      }

      .clock {
        color: var(--d-text);
        font-family: var(--mono);
        font-size: 30px;
        font-weight: 800;
        letter-spacing: 0.03em;
        line-height: 1;
      }

      .clock.danger {
        color: var(--d-red);
        animation: pd-blink 1.4s ease-in-out infinite;
      }

      .clock-side {
        display: flex;
        flex-direction: column;
        align-items: flex-end;
        gap: 2px;
        color: #4f6076;
        font-family: var(--mono);
        font-size: 8.5px;
        letter-spacing: 0.1em;
        text-transform: uppercase;
      }

      .sides {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 8px;
        margin: 10px 0;
      }

      .side {
        padding: 8px 9px;
        border: 1px solid #1d2a3a;
        border-radius: 5px;
        background: rgba(7, 11, 17, 0.65);
      }

      .side.up {
        border-color: rgba(37, 224, 138, 0.26);
      }

      .side.down {
        border-color: rgba(255, 77, 100, 0.26);
      }

      .side-name {
        font-family: var(--mono);
        font-size: 9px;
        font-weight: 800;
        letter-spacing: 0.22em;
        text-transform: uppercase;
      }

      .side.up .side-name {
        color: var(--d-green);
      }

      .side.down .side-name {
        color: var(--d-red);
      }

      .px {
        margin: 2px 0 5px;
        color: #ffffff;
        font-family: var(--mono);
        font-size: 21px;
        font-weight: 800;
        line-height: 1.15;
      }

      .mini {
        display: flex;
        justify-content: space-between;
        gap: 6px;
        font-family: var(--mono);
        font-size: 10px;
        color: #5d6f87;
      }

      .mini b {
        color: var(--d-text);
        font-weight: 700;
        white-space: nowrap;
      }

      .inv-top {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 8px;
        margin-bottom: 6px;
      }

      .mini-label {
        display: block;
        margin-bottom: 2px;
        color: #5d6f87;
        font-family: var(--mono);
        font-size: 8.5px;
        font-weight: 700;
        letter-spacing: 0.12em;
        text-transform: uppercase;
      }

      .inv-shares {
        color: #ffffff;
        font-family: var(--mono);
        font-size: 15px;
        font-weight: 800;
        line-height: 1.2;
      }

      .ratio {
        display: flex;
        height: 6px;
        margin: 2px 0 6px;
        border-radius: 3px;
        background: #18212e;
        overflow: hidden;
      }

      .ratio span {
        display: block;
        height: 100%;
      }

      .ratio .r-up {
        background: linear-gradient(90deg, #138a55, var(--d-green));
      }

      .ratio .r-down {
        background: linear-gradient(90deg, var(--d-red), #9e1f31);
      }

      .badge-hedged {
        padding: 2px 5px;
        border-radius: 3px;
        background: var(--d-green);
        color: #04140b;
        font-size: 8px;
        font-weight: 800;
        letter-spacing: 0.1em;
      }

      .payoff-nums {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 12px;
      }

      .payoff-nums .right {
        text-align: right;
      }

      .payoff-num {
        font-family: var(--mono);
        font-size: clamp(19px, 2.1vw, 24px);
        font-weight: 800;
        letter-spacing: -0.01em;
        line-height: 1.15;
      }

      .bowtie {
        display: block;
        width: 100%;
        height: auto;
        margin: 4px 0 0;
      }

      .bt-axis {
        stroke: #2a3a50;
        stroke-width: 1;
        stroke-dasharray: 2 4;
      }

      .bt-up {
        fill: rgba(37, 224, 138, 0.16);
        stroke: var(--d-green);
        stroke-width: 1.4;
        filter: drop-shadow(0 0 5px rgba(37, 224, 138, 0.45));
      }

      .bt-down {
        fill: rgba(255, 77, 100, 0.14);
        stroke: var(--d-red);
        stroke-width: 1.4;
        filter: drop-shadow(0 0 5px rgba(255, 77, 100, 0.4));
      }

      .bt-cap {
        fill: #4f6076;
        font-family: var(--mono);
        font-size: 8.5px;
        letter-spacing: 0.14em;
        text-transform: uppercase;
      }

      .payoff-foot {
        display: flex;
        justify-content: space-between;
        margin-top: 2px;
        font-family: var(--mono);
        font-size: 8.5px;
        letter-spacing: 0.1em;
        text-transform: uppercase;
      }

      .opp {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: 10px;
        padding: 6px 0;
        border-bottom: 1px dashed rgba(148, 163, 184, 0.12);
      }

      .opp:last-child {
        border-bottom: 0;
      }

      .opp > span {
        color: var(--d-muted);
        font-family: var(--mono);
        font-size: 9px;
        letter-spacing: 0.09em;
        text-transform: uppercase;
      }

      .opp > b {
        color: var(--d-text);
        font-family: var(--mono);
        font-size: 12px;
        font-weight: 700;
        text-align: right;
        white-space: nowrap;
      }

      .levels {
        display: flex;
        flex-direction: column;
        gap: 2px;
      }

      .lvl {
        display: grid;
        grid-template-columns: 52px 1fr 62px;
        align-items: center;
        gap: 8px;
        font-family: var(--mono);
        font-size: 10.5px;
      }

      .lvl-px {
        color: #c9d7e8;
        font-weight: 700;
      }

      .lvl-bar {
        height: 7px;
        border-radius: 2px;
        background: #141d29;
        overflow: hidden;
      }

      .lvl-bar > i {
        display: block;
        height: 100%;
        background: linear-gradient(90deg, rgba(37, 224, 138, 0.25), rgba(37, 224, 138, 0.75));
      }

      .lvl-bar.down > i {
        background: linear-gradient(90deg, rgba(255, 77, 100, 0.25), rgba(255, 77, 100, 0.75));
      }

      .lvl-sz {
        color: #7e91a8;
        text-align: right;
      }

      .buckets {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 7px;
        margin-top: 9px;
      }

      .bucket {
        padding: 5px 6px;
        border: 1px solid var(--d-border);
        border-radius: 4px;
        background: rgba(9, 14, 21, 0.55);
      }

      .bucket > span {
        color: #5d6f87;
        font-family: var(--mono);
        font-size: 8px;
        letter-spacing: 0.14em;
        text-transform: uppercase;
      }

      .bucket > b {
        display: block;
        margin: 2px 0 4px;
        color: #c9d7e8;
        font-family: var(--mono);
        font-size: 11.5px;
        font-weight: 700;
      }

      .bucket-bar {
        height: 3px;
        border-radius: 2px;
        background: #18212e;
        overflow: hidden;
      }

      .bucket-bar > i {
        display: block;
        height: 100%;
        background: var(--d-cyan);
        opacity: 0.75;
      }

      .fill-note {
        margin-top: 9px;
        padding: 6px 8px;
        border: 1px dashed rgba(77, 216, 255, 0.32);
        border-radius: 4px;
        background: rgba(77, 216, 255, 0.05);
        color: #9db9cc;
        font-family: var(--mono);
        font-size: 10.5px;
        line-height: 1.45;
      }

      .fill-note b {
        color: #d4edf9;
      }

      .calib-panel {
        margin-top: 12px;
      }

      .calib-hint {
        color: #46586f;
        font-size: 8.5px;
        letter-spacing: 0.08em;
        white-space: nowrap;
      }

      .calib-panel .act {
        padding: 5px 9px;
        font-size: 9px;
      }

      .calib-grid {
        display: grid;
        grid-template-columns: 1.45fr 1fr;
        gap: 16px;
      }

      .calib-kpis {
        display: grid;
        grid-template-columns: repeat(5, minmax(0, 1fr));
        gap: 8px;
      }

      .kpi {
        padding: 7px 8px;
        border: 1px solid var(--d-border);
        border-radius: 5px;
        background: rgba(7, 11, 17, 0.6);
      }

      .kpi > b {
        display: block;
        margin-top: 2px;
        color: #ffffff;
        font-family: var(--mono);
        font-size: 16px;
        font-weight: 800;
        line-height: 1.2;
      }

      .kpi > em {
        display: block;
        margin-top: 2px;
        color: #46586f;
        font-family: var(--mono);
        font-size: 8.5px;
        font-style: normal;
        letter-spacing: 0.04em;
      }

      .calib-table-wrap {
        margin-top: 10px;
        overflow: auto;
      }

      .calib-table {
        width: 100%;
        border-collapse: collapse;
        font-family: var(--mono);
        font-size: 10.5px;
      }

      .calib-table th {
        padding: 4px 6px;
        border-bottom: 1px solid var(--d-border);
        color: #5d6f87;
        font-size: 8.5px;
        font-weight: 700;
        letter-spacing: 0.12em;
        text-align: right;
        text-transform: uppercase;
      }

      .calib-table th:first-child,
      .calib-table td:first-child {
        text-align: left;
      }

      .calib-table td {
        padding: 4px 6px;
        border-bottom: 1px dashed rgba(148, 163, 184, 0.12);
        color: #c3d2e4;
        text-align: right;
        white-space: nowrap;
      }

      .calib-side {
        display: flex;
        flex-direction: column;
        gap: 6px;
        min-width: 0;
      }

      .cfg-chips {
        display: flex;
        flex-wrap: wrap;
        gap: 5px;
      }

      .cfg {
        padding: 3px 6px;
        border: 1px solid var(--d-border);
        border-radius: 3px;
        color: #5d6f87;
        font-family: var(--mono);
        font-size: 9px;
        letter-spacing: 0.06em;
        text-transform: uppercase;
      }

      .cfg b {
        margin-left: 3px;
        color: var(--d-text);
        font-size: 10px;
      }

      .tune-label {
        margin-top: 9px;
      }

      .tune-when {
        color: #8fa6c4;
        font-family: var(--mono);
        font-size: 10px;
      }

      .tune-kind {
        margin-left: 6px;
        padding: 1px 4px;
        border: 1px solid var(--d-border);
        border-radius: 3px;
        color: #5d6f87;
        font-size: 8px;
        letter-spacing: 0.1em;
        text-transform: uppercase;
      }

      .tune-row {
        display: grid;
        grid-template-columns: minmax(70px, auto) 1fr;
        gap: 2px 8px;
        padding: 5px 0;
        border-bottom: 1px dashed rgba(148, 163, 184, 0.12);
      }

      .tune-row b {
        grid-row: span 2;
        color: var(--d-cyan);
        font-family: var(--mono);
        font-size: 10px;
        text-transform: uppercase;
      }

      .tune-row span {
        color: #c3d2e4;
        font-family: var(--mono);
        font-size: 10.5px;
      }

      .tune-row em {
        color: #5d6f87;
        font-family: var(--mono);
        font-size: 9.5px;
        font-style: normal;
        line-height: 1.4;
      }

      .calib-error {
        margin-top: 4px;
        color: #ff8a99;
        font-family: var(--mono);
        font-size: 10px;
      }

      .phase-panel {
        margin-top: 12px;
      }

      .phase-panel .panel-head {
        margin-bottom: 4px;
      }

      .phase-stat {
        color: #5d6f87;
        font-size: 8.5px;
        letter-spacing: 0.1em;
      }

      .phase-stat b {
        margin-left: 4px;
        color: var(--d-text);
        font-size: 10px;
      }

      .phase-wrap {
        display: flex;
        flex-direction: column;
      }

      .phase-svg {
        display: block;
        width: 100%;
        height: auto;
        max-height: 260px;
      }

      .phase-svg .grid {
        stroke: #223044;
        stroke-width: 1;
      }

      .phase-svg .grid.faint {
        stroke-dasharray: 2 6;
        opacity: 0.55;
      }

      .axis-label {
        fill: #53657c;
        font-family: var(--mono);
        font-size: 9px;
        letter-spacing: 0.12em;
        text-transform: uppercase;
      }

      .axis-hint {
        fill: #3c4d61;
        font-family: var(--mono);
        font-size: 8.5px;
        letter-spacing: 0.06em;
      }

      .pt-label {
        font-family: var(--mono);
        font-size: 9.5px;
        font-weight: 700;
        letter-spacing: 0.08em;
      }

      .phase-legend {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 6px 14px;
        margin-top: 2px;
        color: var(--d-muted);
        font-family: var(--mono);
        font-size: 9px;
        letter-spacing: 0.08em;
      }

      .lg {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        text-transform: uppercase;
      }

      .lg i {
        width: 7px;
        height: 7px;
        border-radius: 50%;
        box-shadow: 0 0 8px currentColor;
      }

      .lg.dim {
        color: #46586f;
      }

      .empty {
        padding: 8px 0;
        color: var(--d-muted);
        font-family: var(--mono);
        font-size: 10.5px;
        letter-spacing: 0.04em;
        line-height: 1.5;
      }

      .desk-foot {
        display: flex;
        flex-wrap: wrap;
        align-items: baseline;
        justify-content: space-between;
        gap: 6px 18px;
        margin-top: 12px;
        padding-top: 10px;
        border-top: 1px solid var(--d-border);
        color: #46586f;
        font-family: var(--mono);
        font-size: 9.5px;
        letter-spacing: 0.03em;
        line-height: 1.5;
      }

      @media (max-width: 1100px) {
        .desk-grid,
        .calib-grid {
          grid-template-columns: 1fr;
        }

        .phase-svg {
          max-height: none;
        }
      }

      @media (max-width: 760px) {
        .calib-kpis {
          grid-template-columns: repeat(2, minmax(0, 1fr));
        }
      }

      @media (max-width: 640px) {
        .desk {
          padding: 12px;
        }

        .desk-head {
          align-items: flex-start;
        }

        .controls {
          width: 100%;
        }

        .ctrl-block.actions {
          width: 100%;
        }

        .act {
          flex: 1;
          justify-content: center;
        }

        .calib-hint {
          display: none;
        }
      }

      @keyframes pd-tape {
        from {
          transform: translateX(0);
        }
        to {
          transform: translateX(-50%);
        }
      }

      @keyframes pd-pulse {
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

      @keyframes pd-blink {
        0%,
        100% {
          opacity: 1;
        }
        50% {
          opacity: 0.55;
        }
      }

      @media (prefers-reduced-motion: reduce) {
        .tape-track {
          animation: none;
        }

        .tape {
          overflow-x: auto;
        }

        .live i,
        .clock.danger {
          animation: none;
        }
      }
`;

/**
 * Mesa operacional de previsões (mercados binários "Up or Down").
 * Consome /prediction/desk em ciclo de 5s, a calibração do modelo em paralelo
 * e permite disparar um ciclo do motor paper ou um ajuste de parâmetros.
 * Todos os números são apenas telemetria simulada.
 */
@Component({
  selector: 'app-prediction',
  imports: [CommonModule],
  template: `
    <h1 class="sr-only">Mesa de previsões</h1>

    <div class="desk">
      <header class="desk-head">
        <div class="head-main">
          <div class="title-row">
            <h2 class="kicker">POLYMARKET DESK</h2>
            <span class="live" [class.warn]="!!error()"><i></i>{{ error() ? 'OFFLINE' : 'LIVE' }}</span>
          </div>
          <div class="badge-row">
            <span class="tag stack">QUANT VOLATILITY STACK</span>
            <span class="tag">HFT DIRECTIONAL + DYNAMIC HEDGE</span>
            <span class="tag">HAR σ · RV1/5/15</span>
            <span class="tag">STUDENT-T ν=5</span>
            <span class="tag">EDGE ≥ THRESHOLD + FEES</span>
            <span class="tag paper">{{ strategy()?.mode || 'PAPER' }}</span>
            @if (strategy(); as st) {
              <span class="tag auto">AUTO {{ st.auto ? 'ON' : 'OFF' }}</span>
            }
          </div>
          <div class="head-sub">
            <span>{{ desk()?.asset || asset() }}</span>
            <span class="sep">/</span>
            <span>{{ desk()?.window || win() }}</span>
            <span class="sep">/</span>
            <span>asOf {{ asOfLabel() }}</span>
            <span class="sep">/</span>
            <span>sync 5s</span>
            @if (strategy(); as st) {
              <span class="sep">/</span>
              <span class="strategy">{{ st.name }}</span>
            }
          </div>
        </div>

        <div class="controls">
          <div class="ctrl-block">
            <span class="ctrl-label">Ativo</span>
            <div class="dchips">
              @for (a of assets; track a) {
                <button type="button" class="dchip" [class.on]="asset() === a" (click)="setAsset(a)">
                  {{ a }}
                </button>
              }
            </div>
          </div>
          <div class="ctrl-block">
            <span class="ctrl-label">Janela</span>
            <div class="dchips">
              @for (w of windows; track w) {
                <button type="button" class="dchip" [class.on]="win() === w" (click)="setWindow(w)">
                  {{ w }}
                </button>
              }
            </div>
          </div>
          <div class="ctrl-block actions">
            <button type="button" class="act primary" [disabled]="running()" (click)="runCycle()">
              <i
                class="pi"
                [class.pi-play]="!running()"
                [class.pi-spinner]="running()"
                [class.pi-spin]="running()"
              ></i>
              Rodar ciclo
            </button>
            <button type="button" class="act ghost" (click)="refresh()">
              <i class="pi pi-refresh" [class.pi-spin]="syncing()"></i>
              Atualizar
            </button>
          </div>
        </div>
      </header>

      @if (error()) {
        <div class="alert">{{ error() }}</div>
      }

      @if (feed().length) {
        <div class="tape" aria-label="Feed de eventos do motor">
          <div class="tape-track" [style.animation-duration.s]="tapeSeconds()">
            @for (set of [0, 1]; track set) {
              <div class="tape-set" [attr.aria-hidden]="set === 1 ? 'true' : null">
                @for (f of feed(); track $index) {
                  <span class="tape-item" [attr.data-tone]="feedTone(f.kind)">
                    <b>{{ f.kind }}</b>
                    <span class="tape-text">{{ f.text }}</span>
                    <em>{{ hhmmss(f.at) }}</em>
                  </span>
                }
              </div>
            }
          </div>
        </div>
      } @else {
        <div class="tape">
          <div class="tape-empty">aguardando eventos do motor…</div>
        </div>
      }

      <section class="desk-grid">
        <article class="panel">
          <header class="panel-head">
            <span class="idx">01</span> Wallet
            <span class="grow"></span>
            @if (wallet(); as w) {
              <span class="state" [class.on]="w.active">{{ w.active ? 'ACTIVE' : 'IDLE' }}</span>
            }
          </header>
          @if (wallet(); as w) {
            <div class="big" [class.pos]="w.pnlAllTime >= 0" [class.neg]="w.pnlAllTime < 0">
              {{ signedUsd(w.pnlAllTime) }}
            </div>
            <div class="micro">PnL all-time · paper</div>
            <div class="kv"><span>Avg trade</span><b>{{ usd(w.avgTrade) }}</b></div>
            <div class="kv"><span>Median trade</span><b>{{ usd(w.medianTrade) }}</b></div>
            <div class="kv"><span>Trades / hr</span><b>{{ num(w.tradesPerHour, 1) }}</b></div>
            <div class="kv"><span>Avg hold</span><b>{{ hold(w.avgHoldSeconds) }}</b></div>
            <div class="kv"><span>Win rate</span><b>{{ pctNum(w.winRatePct) }}</b></div>
            <div class="meter"><i [style.width.%]="clampPct(w.winRatePct)"></i></div>
            <div class="meter-cap"><span>0%</span><span>100%</span></div>
          } @else {
            <div class="empty">aguardando telemetria da carteira…</div>
          }
        </article>

        <article class="panel">
          <header class="panel-head">
            <span class="idx">02</span> Market
            <span class="grow"></span>
            @if (market(); as m) {
              <span
                class="state model"
                [class.fallback]="(m.model || 'har').toLowerCase() === 'fallback'"
              >
                MODEL: {{ (m.model || 'HAR').toUpperCase() }}
              </span>
              <span class="state">{{ m.bookStatus }}</span>
            }
          </header>
          @if (market(); as m) {
            <div class="mkt-title" [title]="m.eventTitle">{{ m.eventTitle }}</div>
            <div class="micro">{{ m.asset }} · {{ m.window }} · até {{ hhmmss(m.endDate) }}</div>
            <div class="clock-row">
              <div class="clock" [class.danger]="secondsLeft() <= 60">{{ countdown() }}</div>
              <div class="clock-side">
                <span>restante</span>
                <span>{{ asOfLabel() }}</span>
              </div>
            </div>
            <div class="meter clock-meter">
              <i [style.width.%]="windowPct()" [class.danger]="secondsLeft() <= 60"></i>
            </div>
            <div class="sides">
              <div class="side up">
                <div class="side-name">Up</div>
                <div class="px">{{ cents(m.up.price) }}</div>
                <div class="mini"><span>fair</span><b>{{ pct(m.up.fairP) }}</b></div>
                <div class="mini">
                  <span>edge</span>
                  <b [class.pos]="m.up.edge >= 0" [class.neg]="m.up.edge < 0">
                    {{ arrow(m.up.edge) }} {{ pp(m.up.edge) }}
                  </b>
                </div>
                <div class="mini">
                  <span>z</span>
                  <b [class.pos]="m.up.zScore >= 0" [class.neg]="m.up.zScore < 0">
                    {{ arrow(m.up.zScore) }} {{ num(m.up.zScore, 2) }}
                  </b>
                </div>
              </div>
              <div class="side down">
                <div class="side-name">Down</div>
                <div class="px">{{ cents(m.down.price) }}</div>
                <div class="mini"><span>fair</span><b>{{ pct(m.down.fairP) }}</b></div>
                <div class="mini">
                  <span>edge</span>
                  <b [class.pos]="m.down.edge >= 0" [class.neg]="m.down.edge < 0">
                    {{ arrow(m.down.edge) }} {{ pp(m.down.edge) }}
                  </b>
                </div>
                <div class="mini">
                  <span>z</span>
                  <b [class.pos]="m.down.zScore >= 0" [class.neg]="m.down.zScore < 0">
                    {{ arrow(m.down.zScore) }} {{ num(m.down.zScore, 2) }}
                  </b>
                </div>
              </div>
            </div>
            <div class="kv">
              <span>Fair P · {{ (m.model || 'HAR').toUpperCase() }}</span>
              <b>{{ pct(m.fairP ?? m.up.fairP) }}</b>
            </div>
            <div class="kv">
              <span>Volume</span>
              <b>{{ m.volume === null ? '—' : usdCompact(m.volume) }}</b>
            </div>
            <div class="kv">
              <span>Liquidez</span>
              <b>{{ m.liquidity === null ? '—' : usdCompact(m.liquidity) }}</b>
            </div>
          } @else {
            <div class="empty">
              Nenhum mercado aberto para {{ asset() }} {{ win() }}. O ciclo pode estar entre janelas.
            </div>
          }
        </article>

        <article class="panel">
          <header class="panel-head">
            <span class="idx">03</span> Inventory
            <span class="grow"></span>
            @if (hedged()) {
              <span class="badge-hedged">HEDGED</span>
            }
          </header>
          @if (inventory(); as inv) {
            <div class="inv-top">
              <div>
                <span class="mini-label">Up shares</span>
                <div class="inv-shares pos">{{ shares(inv.upShares) }}</div>
              </div>
              <div>
                <span class="mini-label">Down shares</span>
                <div class="inv-shares neg">{{ shares(inv.downShares) }}</div>
              </div>
              <div>
                <span class="mini-label">Matched</span>
                <div class="inv-shares">{{ shares(inv.matchedShares) }}</div>
              </div>
            </div>
            <div class="kv"><span>Matched</span><b>{{ pctNum(inv.matchedPct) }}</b></div>
            <div class="ratio">
              <span class="r-up" [style.width.%]="clampPct(inv.sideRatioPct)"></span>
              <span class="r-down" [style.width.%]="restPct(inv.sideRatioPct)"></span>
            </div>
            <div class="kv"><span>Side ratio</span><b>{{ pctNum(inv.sideRatioPct) }}</b></div>
            <div class="kv">
              <span>Net directional</span>
              <b [class.pos]="inv.netDirectionalUsd >= 0" [class.neg]="inv.netDirectionalUsd < 0">
                {{ signedUsd(inv.netDirectionalUsd) }}
              </b>
            </div>
            <div class="kv"><span>Max residual</span><b>{{ usd(inv.maxResidualUsd) }}</b></div>
            <div class="kv">
              <span>Directional rem</span><b>{{ pctNum(inv.directionalRemainderPct) }}</b>
            </div>
            <div class="kv">
              <span>Cheap set</span>
              <b>{{ inv.cheapSetPrice === null ? '—' : cents(inv.cheapSetPrice) }}</b>
            </div>
          } @else {
            <div class="empty">aguardando inventário…</div>
          }
        </article>
      </section>

      <section class="desk-grid">
        <article class="panel">
          <header class="panel-head"><span class="idx">04</span> Payoff bowtie</header>
          @if (payoff(); as p) {
            <div class="payoff-nums">
              <div>
                <span class="mini-label">Se down</span>
                <div class="payoff-num" [class.pos]="p.ifDownUsd >= 0" [class.neg]="p.ifDownUsd < 0">
                  {{ signedUsd(p.ifDownUsd) }}
                </div>
              </div>
              <div class="right">
                <span class="mini-label">Se up</span>
                <div class="payoff-num" [class.pos]="p.ifUpUsd >= 0" [class.neg]="p.ifUpUsd < 0">
                  {{ signedUsd(p.ifUpUsd) }}
                </div>
              </div>
            </div>
            <svg class="bowtie" viewBox="0 0 440 170" role="img" aria-label="Payoff por resultado">
              <line class="bt-axis" x1="220" y1="10" x2="220" y2="140"></line>
              <polygon class="bt-down" [attr.points]="bowtie().downPts"></polygon>
              <polygon class="bt-up" [attr.points]="bowtie().upPts"></polygon>
              <text class="bt-cap" x="220" y="158" text-anchor="middle">matched book</text>
            </svg>
            <div class="payoff-foot">
              <span class="neg">◀ down wing</span>
              <span class="pos">up wing ▶</span>
            </div>
          } @else {
            <div class="empty">aguardando payoff…</div>
          }
        </article>

        <article class="panel">
          <header class="panel-head"><span class="idx">05</span> Model-book opportunities</header>
          @if (opportunities().length) {
            @for (o of opportunities(); track $index) {
              <div class="opp">
                <span>{{ o.label }}</span>
                <b
                  [class.pos]="toneOfValue(o.value) === 'pos'"
                  [class.neg]="toneOfValue(o.value) === 'neg'"
                >
                  {{ o.value }}
                </b>
              </div>
            }
          } @else {
            <div class="empty">sem oportunidades no livro.</div>
          }
        </article>

        <article class="panel">
          <header class="panel-head">
            <span class="idx">06</span> Where a buy lands
            @if (askCurve(); as ac) {
              <span class="grow"></span>
              <span class="state" [class.down]="askTone() === 'neg'">{{ ac.outcome }}</span>
            }
          </header>
          @if (askCurve(); as ac) {
            @if (ac.levels.length) {
              <div class="levels">
                @for (l of ac.levels; track $index) {
                  <div class="lvl">
                    <span class="lvl-px">{{ levelCents(l.price) }}</span>
                    <span class="lvl-bar" [class.down]="askTone() === 'neg'">
                      <i [style.width.%]="depthPct(l.size)"></i>
                    </span>
                    <span class="lvl-sz">{{ shares(l.size) }}</span>
                  </div>
                }
              </div>
            } @else {
              <div class="empty">Sem níveis no livro.</div>
            }
            <div class="buckets">
              <div class="bucket">
                <span>Early</span>
                <b>{{ shares(ac.buckets.early) }}</b>
                <div class="bucket-bar"><i [style.width.%]="bucketPct(ac.buckets.early)"></i></div>
              </div>
              <div class="bucket">
                <span>Mid</span>
                <b>{{ shares(ac.buckets.mid) }}</b>
                <div class="bucket-bar"><i [style.width.%]="bucketPct(ac.buckets.mid)"></i></div>
              </div>
              <div class="bucket">
                <span>Late</span>
                <b>{{ shares(ac.buckets.late) }}</b>
                <div class="bucket-bar"><i [style.width.%]="bucketPct(ac.buckets.late)"></i></div>
              </div>
            </div>
            @if (ac.betterFill; as bf) {
              <div class="fill-note">
                para <b>{{ shares(bf.shares) }}</b> shares: avg
                <b>{{ levelCents(bf.avgPrice) }}</b> (impacto
                <b>{{ num(bf.impactPct, 2) }}%</b>)
              </div>
            }
          } @else {
            <div class="empty">Livro indisponível.</div>
          }
        </article>
      </section>

      <article class="panel calib-panel">
        <header class="panel-head">
          <span class="idx">07</span> Auto-melhoria
          <span class="grow"></span>
          <span class="calib-hint">legado · a auto-melhoria ativa está no laboratório</span>
          <a class="act ghost" href="/app/prediction/agents">Laboratório de estratégias →</a>
          <button type="button" class="act ghost" [disabled]="tuning()" (click)="runTune()">
            <i
              class="pi"
              [class.pi-sliders-h]="!tuning()"
              [class.pi-spinner]="tuning()"
              [class.pi-spin]="tuning()"
            ></i>
            Rodar auto-ajuste
          </button>
        </header>
        @if (calibration(); as c) {
          <div class="calib-grid">
            <div>
              <div class="calib-kpis">
                <div class="kpi">
                  <span class="mini-label">Amostras</span>
                  <b>{{ num(c.n) }}</b>
                </div>
                <div class="kpi">
                  <span class="mini-label">Brier</span>
                  <b
                    [class.pos]="brierBetter(c)"
                    [class.neg]="c.brier !== null && !brierBetter(c)"
                  >
                    {{ c.brier === null ? '—' : num(c.brier, 3) }}
                  </b>
                  <em>baseline {{ num(c.brierBaseline || 0.25, 3) }}</em>
                </div>
                <div class="kpi">
                  <span class="mini-label">Gap calibração</span>
                  <b [class.pos]="c.gap !== null && c.gap < 0" [class.neg]="c.gap !== null && c.gap > 0">
                    {{ c.gap === null ? '—' : signedNum(c.gap, 3) }}
                  </b>
                </div>
                <div class="kpi">
                  <span class="mini-label">Edge realizado</span>
                  <b>{{ c.realizedEdgePerContract === null ? '—' : signedCents(c.realizedEdgePerContract) }}</b>
                  <em>por contrato</em>
                </div>
                <div class="kpi">
                  <span class="mini-label">Edge modelado</span>
                  <b>{{ c.modeledEdgePerContract === null ? '—' : signedCents(c.modeledEdgePerContract) }}</b>
                  <em>por contrato</em>
                </div>
              </div>
              <div class="calib-table-wrap">
                <table class="calib-table">
                  <thead>
                    <tr>
                      <th>Faixa</th>
                      <th>N</th>
                      <th>Avg P</th>
                      <th>Win rate</th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (b of c.buckets; track $index) {
                      <tr>
                        <td>{{ b.range || b.label || '—' }}</td>
                        <td>{{ num(b.n) }}</td>
                        <td>{{ b.avgP === null ? '—' : pct(b.avgP) }}</td>
                        <td>{{ b.winRate === null ? '—' : pct(b.winRate) }}</td>
                      </tr>
                    } @empty {
                      <tr>
                        <td colspan="4">sem buckets ainda</td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            </div>
            <div class="calib-side">
              <span class="mini-label">Config atual</span>
              <div class="cfg-chips">
                <span class="cfg">edge <b>{{ edgeCents(c.configAtual.edgeThreshold) }}</b></span>
                <span class="cfg">fee <b>{{ edgeCents(c.configAtual.feeBuffer) }}</b></span>
                <span class="cfg">max <b>{{ num(c.configAtual.maxShares) }}</b></span>
                <span class="cfg">step <b>{{ num(c.configAtual.sizeStep) }}</b></span>
                <span class="cfg">hedge <b>{{ pct(c.configAtual.hedgeRatio) }}</b></span>
              </div>
              <span class="mini-label tune-label">Último ajuste</span>
              @if (c.lastTune; as lt) {
                <div class="tune-when">
                  {{ shortDate(lt.createdAt) }}
                  <span class="tune-kind">{{ lt.kind || 'ajuste' }}</span>
                </div>
                @for (ch of lt.changes; track $index) {
                  <div class="tune-row">
                    <b>{{ ch.param }}</b>
                    <span>{{ fmtParam(ch.param, ch.from) }} → {{ fmtParam(ch.param, ch.to) }}</span>
                    <em>{{ ch.reason }}</em>
                  </div>
                } @empty {
                  <div class="empty">sem mudanças registradas</div>
                }
              } @else {
                <div class="empty">nenhum ajuste rodado ainda</div>
              }
              @if (tuneError()) {
                <div class="calib-error">{{ tuneError() }}</div>
              }
            </div>
          </div>
        } @else {
          <div class="empty">aguardando dados de calibração…</div>
        }
      </article>

      <article class="panel phase-panel">
        <header class="panel-head">
          <span class="idx">08</span> Inventory phase portrait
          @if (phase(); as ph) {
            <span class="grow"></span>
            <span class="phase-stat">
              net
              <b [class.pos]="ph.netDirectionalValue >= 0" [class.neg]="ph.netDirectionalValue < 0">
                {{ signedUsd(ph.netDirectionalValue) }}
              </b>
            </span>
            <span class="phase-stat">max residual <b>{{ usd(ph.maxResidualUsd) }}</b></span>
          }
        </header>
        @if (phaseView().length) {
          <div class="phase-wrap">
            <svg
              class="phase-svg"
              viewBox="0 0 700 300"
              role="img"
              aria-label="Retrato de fase do inventário por ativo"
            >
              <line class="grid" x1="350" y1="30" x2="350" y2="255"></line>
              <line class="grid" x1="40" y1="255" x2="660" y2="255"></line>
              <line class="grid faint" x1="40" y1="155" x2="660" y2="155"></line>
              <text class="axis-label" x="350" y="18" text-anchor="middle">risco residual ↑</text>
              <text class="axis-label" x="40" y="278">← long down</text>
              <text class="axis-label" x="350" y="278" text-anchor="middle">direção líquida</text>
              <text class="axis-label" x="660" y="278" text-anchor="end">long up →</text>
              <text class="axis-hint" x="356" y="243">centro = inventário casado</text>
              @for (pt of phaseView(); track pt.asset) {
                <circle
                  [attr.cx]="pt.cx"
                  [attr.cy]="pt.cy"
                  [attr.r]="pt.r"
                  [attr.fill]="pt.color"
                  fill-opacity="0.2"
                  [attr.stroke]="pt.color"
                  stroke-width="1.5"
                ></circle>
                <text
                  class="pt-label"
                  [attr.x]="pt.cx + pt.r + 6"
                  [attr.y]="pt.cy + 4"
                  [attr.fill]="pt.color"
                >
                  {{ pt.asset }}
                </text>
              }
            </svg>
            <div class="phase-legend">
              @for (a of assets; track a) {
                <span class="lg"><i [style.background]="assetColor(a)"></i>{{ a }}</span>
              }
              <span class="lg dim">tamanho = posição</span>
            </div>
          </div>
        } @else {
          <div class="empty">Sem inventário para desenhar o retrato de fase.</div>
        }
      </article>

      <footer class="desk-foot">
        <span>
          Simulação paper com preços públicos da Polymarket — sem dinheiro real. Conteúdo educacional,
          não é recomendação.
        </span>
        <span>engine {{ desk()?.asset || asset() }}/{{ desk()?.window || win() }} · feed 5s</span>
      </footer>
    </div>
  `,
})
export class PredictionComponent implements OnDestroy {
  private readonly api = inject(ApiService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly doc = inject(DOCUMENT);

  readonly assets = ['BTC', 'ETH', 'SOL', 'XRP'] as const;
  readonly windows = ['5m', '15m'] as const;

  readonly asset = signal<string>('BTC');
  readonly win = signal<string>('5m');
  readonly desk = signal<DeskResponse | null>(null);
  readonly error = signal<string | null>(null);
  readonly syncing = signal(false);
  readonly running = signal(false);
  readonly calibration = signal<Calibration | null>(null);
  readonly tuning = signal(false);
  readonly tuneError = signal<string | null>(null);

  private readonly deskStyle?: HTMLStyleElement;
  private readonly now = signal(Date.now());
  private readonly receivedAt = signal(Date.now());
  private readonly pollTimer: ReturnType<typeof setInterval>;
  private readonly clockTimer: ReturnType<typeof setInterval>;
  private requestSeq = 0;

  readonly strategy = computed<DeskStrategy | null>(() => this.desk()?.strategy ?? null);
  readonly market = computed<DeskMarket | null>(() => this.desk()?.market ?? null);
  readonly feed = computed<DeskFeedItem[]>(() => this.desk()?.feed ?? []);
  readonly wallet = computed<DeskWallet | null>(() => this.desk()?.wallet ?? null);
  readonly inventory = computed<DeskInventory | null>(() => this.desk()?.inventory ?? null);
  readonly payoff = computed<DeskPayoff | null>(() => this.desk()?.payoff ?? null);
  readonly opportunities = computed<DeskOpportunity[]>(() => this.desk()?.opportunities ?? []);
  readonly askCurve = computed<AskCurve | null>(() => this.desk()?.askCurve ?? null);
  readonly phase = computed<DeskPhase | null>(() => this.desk()?.phase ?? null);

  readonly tapeSeconds = computed(() => Math.max(30, this.feed().length * 9));
  readonly hedged = computed(() => (this.inventory()?.matchedPct ?? 0) >= 80);

  readonly secondsLeft = computed(() => {
    const d = this.desk();
    if (!d?.market) return 0;
    if (Number.isFinite(d.market.secondsLeft)) {
      const elapsed = Math.max(0, Math.floor((this.now() - this.receivedAt()) / 1000));
      return Math.max(0, d.market.secondsLeft - elapsed);
    }
    const endAt = Date.parse(d.market.endDate);
    if (!Number.isFinite(endAt)) return 0;
    return Math.max(0, Math.round((endAt - this.now()) / 1000));
  });

  readonly countdown = computed(() => this.mmss(this.secondsLeft()));

  readonly windowPct = computed(() => {
    const total = this.win() === '15m' ? 900 : 300;
    return Math.max(0, Math.min(100, (this.secondsLeft() / total) * 100));
  });

  readonly asOfLabel = computed(() => this.hhmmss(this.desk()?.asOf ?? ''));

  readonly askTone = computed(() =>
    (this.askCurve()?.outcome ?? '').toUpperCase().includes('DOWN') ? 'neg' : 'pos',
  );

  readonly askMax = computed(() =>
    Math.max(1, ...(this.askCurve()?.levels ?? []).map((l) => l.size ?? 0)),
  );

  readonly bucketMax = computed(() => {
    const b = this.askCurve()?.buckets;
    return Math.max(1, b?.early ?? 0, b?.mid ?? 0, b?.late ?? 0);
  });

  readonly bowtie = computed(() => {
    const p = this.payoff();
    const up = Math.abs(p?.ifUpUsd ?? 0);
    const down = Math.abs(p?.ifDownUsd ?? 0);
    const max = Math.max(up, down, 1);
    const cx = 220;
    const cy = 74;
    const half = 54;
    const upH = Math.max(6, (up / max) * half);
    const downH = Math.max(6, (down / max) * half);
    return {
      upPts: `${cx},${cy} 400,${cy - upH} 400,${cy + upH}`,
      downPts: `${cx},${cy} 40,${cy - downH} 40,${cy + downH}`,
    };
  });

  readonly phaseView = computed<PhaseDot[]>(() => {
    const pts = this.phase()?.points ?? [];
    if (!pts.length) return [];
    const maxX = Math.max(1, ...pts.map((p) => Math.abs(p.x ?? 0)));
    const ys = pts.map((p) => p.y ?? 0);
    const yMin = Math.min(0, ...ys);
    const yMax = Math.max(1, ...ys);
    const span = Math.max(1, yMax - yMin);
    const maxS = Math.max(1, ...pts.map((p) => p.size ?? 0));
    return pts.map((p) => {
      const size = p.size ?? 0;
      return {
        asset: (p.asset || '?').toUpperCase(),
        cx: 350 + ((p.x ?? 0) / maxX) * 290,
        cy: 255 - (((p.y ?? 0) - yMin) / span) * 200,
        r: 5 + Math.sqrt(size / maxS) * 10,
        color: this.assetColor(p.asset),
      };
    });
  });

  private readonly f0 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
  private readonly f1 = new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  private readonly f2 = new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  private readonly f3 = new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  });
  private readonly fMax2 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });

  constructor() {
    // O CSS da mesa é extenso; injetá-lo em runtime mantém o orçamento de
    // estilos por componente do build e sai do DOM junto com a página.
    this.deskStyle = this.doc.createElement('style');
    this.deskStyle.setAttribute('data-desk', 'prediction');
    this.deskStyle.textContent = DESK_STYLES;
    this.doc.head.appendChild(this.deskStyle);
    this.load();
    this.loadCalibration();
    this.pollTimer = setInterval(() => this.poll(), 5000);
    this.clockTimer = setInterval(() => this.now.set(Date.now()), 1000);
  }

  ngOnDestroy(): void {
    clearInterval(this.pollTimer);
    clearInterval(this.clockTimer);
    this.deskStyle?.remove();
  }

  setAsset(asset: string): void {
    if (this.asset() === asset) return;
    this.asset.set(asset);
    this.desk.set(null);
    this.error.set(null);
    this.load();
  }

  setWindow(w: string): void {
    if (this.win() === w) return;
    this.win.set(w);
    this.desk.set(null);
    this.error.set(null);
    this.load();
  }

  refresh(): void {
    this.load();
  }

  runCycle(): void {
    if (this.running()) return;
    this.running.set(true);
    this.error.set(null);
    this.api
      .post<unknown>('/prediction/strategy/run', { asset: this.asset(), window: this.win() })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.running.set(false);
          this.load();
          this.loadCalibration();
        },
        error: (err: unknown) => {
          this.running.set(false);
          this.error.set(this.messageOf(err));
        },
      });
  }

  runTune(): void {
    if (this.tuning()) return;
    this.tuning.set(true);
    this.tuneError.set(null);
    this.api
      .post<unknown>('/prediction/tune', {})
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.tuning.set(false);
          this.loadCalibration();
        },
        error: (err: unknown) => {
          this.tuning.set(false);
          this.tuneError.set(this.messageOf(err, 'Falha ao rodar o auto-ajuste.'));
        },
      });
  }

  private poll(): void {
    if (typeof document !== 'undefined' && document.hidden) return;
    this.load();
    this.loadCalibration();
  }

  private load(): void {
    const seq = ++this.requestSeq;
    const asset = this.asset();
    const win = this.win();
    this.syncing.set(true);
    this.api
      .get<DeskResponse>(
        `/prediction/desk?asset=${encodeURIComponent(asset)}&window=${encodeURIComponent(win)}`,
      )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data) => {
          if (seq !== this.requestSeq) return;
          this.desk.set(data);
          this.error.set(null);
          this.syncing.set(false);
          this.receivedAt.set(Date.now());
          this.now.set(Date.now());
        },
        error: (err: unknown) => {
          if (seq !== this.requestSeq) return;
          this.error.set(this.messageOf(err));
          this.syncing.set(false);
        },
      });
  }

  /**
   * Calibração é telemetria independente do mercado: tolerante a falha,
   * mantém o último retrato válido e mostra "aguardando dados" quando vazia.
   */
  private loadCalibration(): void {
    this.api
      .get<Calibration>('/prediction/calibration')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data) => this.calibration.set(data),
        error: () => undefined,
      });
  }

  private messageOf(err: unknown, fallback?: string): string {
    const e = err as { error?: { message?: string }; message?: string } | null;
    return (
      e?.error?.message ||
      e?.message ||
      fallback ||
      'Falha ao consultar a mesa de previsões. Verifique se o motor está ativo.'
    );
  }

  brierBetter(c: Calibration): boolean {
    return c.brier !== null && c.brier <= (c.brierBaseline || 0.25);
  }

  // ————— Formatação (pt-BR) —————

  num(value: number | null | undefined, digits = 0): string {
    const n = value ?? 0;
    if (digits <= 0) return this.f0.format(n);
    if (digits === 1) return this.f1.format(n);
    if (digits === 2) return this.f2.format(n);
    return this.f3.format(n);
  }

  signedNum(value: number | null | undefined, digits = 3): string {
    const n = value ?? 0;
    return `${n < 0 ? '−' : '+'}${this.num(Math.abs(n), digits)}`;
  }

  shares(value: number | null | undefined): string {
    return this.fMax2.format(value ?? 0);
  }

  usd(value: number | null | undefined, digits = 0): string {
    const n = value ?? 0;
    const f = digits === 2 ? this.f2 : digits === 1 ? this.f1 : this.f0;
    return `${n < 0 ? '−' : ''}US$ ${f.format(Math.abs(n))}`;
  }

  signedUsd(value: number | null | undefined, digits = 0): string {
    const n = value ?? 0;
    const f = digits === 2 ? this.f2 : digits === 1 ? this.f1 : this.f0;
    return `${n < 0 ? '−' : '+'}US$ ${f.format(Math.abs(n))}`;
  }

  usdCompact(value: number | null | undefined): string {
    const n = value ?? 0;
    const sign = n < 0 ? '−' : '';
    const abs = Math.abs(n);
    if (abs >= 1_000_000) return `${sign}US$ ${this.num(abs / 1_000_000, 2)} mi`;
    if (abs >= 1_000) return `${sign}US$ ${this.num(abs / 1_000, 1)} mil`;
    return this.usd(n, 0);
  }

  /** Preços do livro podem chegar em fração (0–1) ou já em centavos. */
  private readonly priceScale = computed(() => {
    const m = this.market();
    if (!m) return 100;
    const max = Math.max(m.up?.price ?? 0, m.down?.price ?? 0);
    return max <= 1.05 ? 100 : 1;
  });

  private readonly levelScale = computed(() => {
    const levels = this.askCurve()?.levels ?? [];
    const max = Math.max(...levels.map((l) => l.price ?? 0), 0);
    return max <= 1.05 ? 100 : 1;
  });

  cents(value: number | null | undefined): string {
    return `${this.f1.format((value ?? 0) * this.priceScale())}¢`;
  }

  levelCents(value: number | null | undefined): string {
    return `${this.f1.format((value ?? 0) * this.levelScale())}¢`;
  }

  pct(value: number | null | undefined): string {
    const n = value ?? 0;
    return `${this.f1.format(Math.abs(n) <= 1.05 ? n * 100 : n)}%`;
  }

  /** Campos terminados em Pct já vêm em pontos percentuais (0–100). */
  pctNum(value: number | null | undefined): string {
    return `${this.f1.format(value ?? 0)}%`;
  }

  pp(value: number | null | undefined): string {
    const n = value ?? 0;
    const p = Math.abs(n) <= 1.5 ? n * 100 : n;
    const sign = p > 0 ? '+' : p < 0 ? '−' : '';
    return `${sign}${this.f2.format(Math.abs(p))}pp`;
  }

  edgeCents(value: number | null | undefined): string {
    const n = value ?? 0;
    const c = Math.abs(n) <= 1.5 ? n * 100 : n;
    return `${this.f2.format(c)}¢`;
  }

  signedCents(value: number | null | undefined): string {
    const n = value ?? 0;
    const c = Math.abs(n) <= 1.5 ? n * 100 : n;
    return `${c < 0 ? '−' : '+'}${this.f2.format(Math.abs(c))}¢`;
  }

  arrow(value: number | null | undefined): string {
    const n = value ?? 0;
    return n > 0 ? '▲' : n < 0 ? '▼' : '·';
  }

  clampPct(value: number | null | undefined): number {
    return Math.max(0, Math.min(100, value ?? 0));
  }

  restPct(value: number | null | undefined): number {
    return Math.max(0, 100 - this.clampPct(value));
  }

  depthPct(size: number | null | undefined): number {
    return Math.max(0, Math.min(100, ((size ?? 0) / this.askMax()) * 100));
  }

  bucketPct(size: number | null | undefined): number {
    return Math.max(0, Math.min(100, ((size ?? 0) / this.bucketMax()) * 100));
  }

  hold(seconds: number | null | undefined): string {
    const s = Math.max(0, Math.round(seconds ?? 0));
    if (s < 60) return `${s}s`;
    const m = Math.floor(s / 60);
    const r = s % 60;
    if (m < 60) return `${m}m${String(r).padStart(2, '0')}s`;
    const h = Math.floor(m / 60);
    return `${h}h${String(m % 60).padStart(2, '0')}m`;
  }

  mmss(seconds: number | null | undefined): string {
    const s = Math.max(0, Math.floor(seconds ?? 0));
    return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  }

  hhmmss(iso: string | null | undefined): string {
    if (!iso) return '--:--:--';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso.slice(11, 19) || '--:--:--';
    return d.toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  }

  shortDate(iso: string | null | undefined): string {
    if (!iso) return '--';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  fmtParam(param: string, value: string | number): string {
    const n = typeof value === 'number' ? value : Number(value);
    if (!Number.isFinite(n)) return String(value);
    const p = (param || '').toLowerCase();
    if (p.includes('edge') || p.includes('fee') || p.includes('threshold')) {
      return this.edgeCents(n);
    }
    if (p.includes('ratio') || p.includes('pct')) return this.pctNum(n);
    return this.num(n, 2);
  }

  assetColor(asset: string | null | undefined): string {
    switch ((asset ?? '').toUpperCase()) {
      case 'BTC':
        return '#f7931a';
      case 'ETH':
        return '#8b9cf7';
      case 'SOL':
        return '#14f195';
      case 'XRP':
        return '#5ac8fa';
      default:
        return '#9aa8bf';
    }
  }

  feedTone(kind: string | null | undefined): string {
    const k = (kind ?? '').toUpperCase();
    if (k.includes('GONE') || k.includes('SELL') || k.includes('EXIT')) return 'neg';
    if (k.includes('HEDGE') || k.includes('MATCH') || k.includes('FILL')) return 'warn';
    if (k.includes('FAIR')) return 'info';
    if (k.includes('EDGE') || k.includes('BUY') || k.includes('OPEN')) return 'pos';
    return 'dim';
  }

  toneOfValue(value: string | number): string {
    const raw =
      typeof value === 'number'
        ? value
        : Number.parseFloat(value.replace(/[^\d,.-]/g, '').replace(',', '.'));
    if (!Number.isFinite(raw)) return '';
    return raw > 0 ? 'pos' : raw < 0 ? 'neg' : '';
  }
}
