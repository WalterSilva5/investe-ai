import {
  AgentDecisionView,
  AgentDetail,
  AgentSnapshotView,
  AgentSummary,
  AgentTradeView,
  AgentsOverview,
} from './agent.types';

/**
 * Exportação de dados do Laboratório de estratégias (CSV/JSON).
 *
 * CSV usa `;` como separador e BOM, para abrir direto no Excel/LibreOffice
 * em português. Cabeçalhos em minúsculas, sem acento.
 */

export type ExportFormat = 'csv' | 'json';

export type AgentDataSection = 'summary' | 'trades' | 'snapshots' | 'decisions' | 'all';

const SUMMARY_SECTIONS: AgentDataSection[] = ['summary', 'trades', 'snapshots', 'decisions'];

export function normalizeExportFormat(input: unknown): ExportFormat {
  return String(input ?? 'csv').toLowerCase() === 'json' ? 'json' : 'csv';
}

export function normalizeExportSection(input: unknown): AgentDataSection {
  const value = String(input ?? 'all').toLowerCase();
  return (['summary', 'trades', 'snapshots', 'decisions', 'all'] as const).includes(
    value as AgentDataSection,
  )
    ? (value as AgentDataSection)
    : 'all';
}

export function stampFilename(at = new Date()): string {
  const pad = (value: number): string => String(value).padStart(2, '0');
  return (
    `${at.getFullYear()}${pad(at.getMonth() + 1)}${pad(at.getDate())}` +
    `_${pad(at.getHours())}${pad(at.getMinutes())}${pad(at.getSeconds())}`
  );
}

export function slugify(input: string): string {
  return (
    input
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'estrategia'
  );
}

function cell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const text = typeof value === 'number' ? String(value).replace('.', ',') : String(value);
  return /[";\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function toCsv(headers: string[], rows: unknown[][]): string {
  const lines = [headers.join(';'), ...rows.map((row) => row.map(cell).join(';'))];
  return `﻿${lines.join('\n')}\n`;
}

function bool(value: boolean | null | undefined): string {
  if (value === null || value === undefined) return '';
  return value ? 'sim' : 'nao';
}

export function rankingCsv(agents: AgentSummary[]): string {
  return toCsv(
    [
      'id',
      'nome',
      'tipo',
      'situacao',
      'versao',
      'saldo',
      'lucro_usd',
      'retorno_pct',
      'operacoes',
      'encerradas',
      'acertos',
      'erros',
      'taxa_acerto_pct',
      'calibracao_brier',
      'queda_max_pct',
      'pontos',
      'pronta_avaliacao',
      'recentes_encerradas',
      'recentes_taxa_acerto_pct',
      'recentes_retorno_pct',
    ],
    agents.map((a) => [
      a.id,
      a.name,
      a.kind,
      a.status,
      a.generation,
      a.equity,
      a.pnlUsd,
      a.roiPct,
      a.trades,
      a.settled,
      a.wins,
      a.losses,
      a.settled ? a.winRatePct : '',
      a.brier ?? '',
      a.drawdownPct,
      a.score,
      bool(a.readiness.ready),
      a.recent?.settled ?? '',
      a.recent?.settled ? a.recent.winRatePct : '',
      a.recent?.settled ? a.recent.roiPct : '',
    ]),
  );
}

export function rankingExportJson(view: AgentsOverview): Record<string, unknown> {
  return {
    geradoEm: new Date().toISOString(),
    formato: 'laboratorio-estrategias/ranking+v1',
    geracao: view.generation,
    totais: view.totals,
    campeaoId: view.champion?.id ?? null,
    estrategias: view.agents.map((a) => agentSummaryJson(a)),
  };
}

function agentSummaryJson(a: AgentSummary): Record<string, unknown> {
  return {
    id: a.id,
    nome: a.name,
    tipo: a.kind,
    situacao: a.status,
    versao: a.generation,
    tese: a.prompt,
    config: a.config,
    saldoInicial: a.initialBankroll,
    saldo: a.equity,
    lucroUsd: a.pnlUsd,
    retornoPct: a.roiPct,
    operacoes: a.trades,
    encerradas: a.settled,
    acertos: a.wins,
    erros: a.losses,
    taxaAcertoPct: a.settled ? a.winRatePct : null,
    calibracaoBrier: a.brier,
    quedaMaxPct: a.drawdownPct,
    pontos: a.score,
    prontaAvaliacao: a.readiness.ready,
    criterios: a.readiness.checks,
    recentes: a.recent ?? null,
    criadaEm: a.createdAt,
    atualizadaEm: a.updatedAt,
  };
}

export function agentSummaryCsv(detail: AgentDetail): string {
  return toCsv(
    [
      'id',
      'nome',
      'tipo',
      'situacao',
      'versao',
      'saldo_inicial',
      'saldo',
      'lucro_usd',
      'retorno_pct',
      'operacoes',
      'encerradas',
      'taxa_acerto_pct',
      'calibracao_brier',
      'queda_max_pct',
      'pontos',
      'pronta_avaliacao',
    ],
    [
      [
        detail.id,
        detail.name,
        detail.kind,
        detail.status,
        detail.generation,
        detail.initialBankroll,
        detail.equity,
        detail.pnlUsd,
        detail.roiPct,
        detail.trades,
        detail.settled,
        detail.settled ? detail.winRatePct : '',
        detail.brier ?? '',
        detail.drawdownPct,
        detail.score,
        bool(detail.readiness.ready),
      ],
    ],
  );
}

export function tradesCsv(trades: AgentTradeView[]): string {
  return toCsv(
    [
      'id',
      'ativo',
      'janela',
      'mercado',
      'lado',
      'cotas',
      'preco',
      'custo_usd',
      'resultado_usd',
      'probabilidade',
      'modelo',
      'encerrada',
      'venceu_alta',
      'encerrada_em',
      'criada_em',
    ],
    trades.map((t) => [
      t.id,
      t.asset,
      t.window,
      t.marketSlug,
      t.side,
      t.shares,
      t.price,
      t.costUsd ?? '',
      t.pnlUsd ?? '',
      t.fairPAtEntry ?? '',
      t.model ?? '',
      bool(t.settledAt !== null),
      t.resolvedUp === null ? '' : bool(t.resolvedUp),
      t.settledAt ?? '',
      t.createdAt,
    ]),
  );
}

export function snapshotsCsv(snaps: AgentSnapshotView[]): string {
  return toCsv(
    ['id', 'data', 'saldo', 'caixa', 'lucro_usd', 'queda_pct', 'calibracao_brier', 'operacoes'],
    snaps.map((s) => [s.id, s.createdAt, s.equity, s.cash, s.pnlUsd, s.drawdown, s.brier ?? '', s.trades]),
  );
}

export function decisionsCsv(decisions: AgentDecisionView[]): string {
  return toCsv(
    [
      'id',
      'data',
      'ativo',
      'janela',
      'mercado',
      'acao',
      'confianca',
      'tamanho_pct',
      'motivo',
      'tokens_entrada',
      'tokens_saida',
    ],
    decisions.map((d) => [
      d.id,
      d.createdAt,
      d.asset,
      d.window,
      d.marketSlug,
      d.action,
      d.confidence ?? '',
      d.sizePct ?? '',
      d.reason ?? '',
      d.tokensIn ?? '',
      d.tokensOut ?? '',
    ]),
  );
}

export function agentExportJson(detail: AgentDetail, section: AgentDataSection): Record<string, unknown> {
  const base = {
    geradoEm: new Date().toISOString(),
    formato: 'laboratorio-estrategias/estrategia+v1',
    estrategia: agentSummaryJson(detail),
  };
  if (section === 'summary') return base;
  const full = {
    ...base,
    operacoes: detail.tradeHistory,
    evolucaoSaldo: detail.snapshots,
    decisoes: detail.decisions,
    posicoesAbertas: detail.openPositions,
  };
  if (section === 'all') return full;
  if (section === 'trades') return { ...base, operacoes: detail.tradeHistory };
  if (section === 'snapshots') return { ...base, evolucaoSaldo: detail.snapshots };
  return { ...base, decisoes: detail.decisions };
}

export function isCsvSection(section: AgentDataSection): boolean {
  return SUMMARY_SECTIONS.includes(section);
}
