import {
  agentExportJson,
  decisionsCsv,
  isCsvSection,
  normalizeExportFormat,
  normalizeExportSection,
  rankingCsv,
  rankingExportJson,
  slugify,
  snapshotsCsv,
  stampFilename,
  tradesCsv,
} from './agent-export';
import { AgentDetail, AgentSummary, AgentsOverview } from './agent.types';

function summary(overrides: Partial<AgentSummary> = {}): AgentSummary {
  return {
    id: 'a1',
    tenantId: 't1',
    name: 'Edge "Hunter"; v2',
    kind: 'quant',
    status: 'ACTIVE',
    generation: 2,
    parentId: null,
    prompt: 'tese',
    config: { edgeThreshold: 0.03 } as never,
    initialBankroll: 1000,
    cash: 1100,
    equity: 1120.85,
    openCostUsd: 0,
    pnlUsd: 120.85,
    roiPct: 12.08,
    trades: 24,
    settled: 22,
    wins: 15,
    losses: 7,
    winRatePct: 68.18,
    brier: 0.22,
    drawdownPct: 3.24,
    score: 22.83,
    readiness: {
      ready: false,
      checks: [{ key: 'sample', label: 'Amostra', ok: false, value: '22', target: '≥ 50' }],
    },
    lastRunAt: null,
    lastDecisionAt: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
    ...overrides,
  };
}

describe('agent-export (dados do laboratório)', () => {
  it('normaliza formato e seção, com padrão seguro', () => {
    expect(normalizeExportFormat('JSON')).toBe('json');
    expect(normalizeExportFormat('xml')).toBe('csv');
    expect(normalizeExportFormat(undefined)).toBe('csv');
    expect(normalizeExportSection('trades')).toBe('trades');
    expect(normalizeExportSection('tudo')).toBe('all');
    expect(isCsvSection('all')).toBe(false);
    expect(isCsvSection('trades')).toBe(true);
  });

  it('gera nomes de arquivo ordenáveis e slugs seguros', () => {
    expect(stampFilename(new Date(2026, 0, 2, 3, 4, 5))).toBe('20260102_030405');
    expect(slugify('Edge "Hunter"; v2')).toBe('edge-hunter-v2');
  });

  it('ranking CSV escapa nome com aspas e ponto e vírgula', () => {
    const csv = rankingCsv([summary()]);
    const lines = csv.split('\n');
    expect(lines[0]).toContain('nome;tipo;situacao');
    expect(lines[1]).toContain('"Edge ""Hunter""; v2"');
    expect(lines[1]).toContain('1120,85');
    expect(csv.charCodeAt(0)).toBe(0xfeff);
  });

  it('ranking JSON traz tese, config e critérios', () => {
    const view: AgentsOverview = {
      agents: [summary()],
      champion: null,
      generation: 2,
      evolution: null,
      totals: { agents: 1, active: 1, settled: 22, trades: 24 },
    };
    const json = rankingExportJson(view);
    expect(json['formato']).toBe('laboratorio-estrategias/ranking+v1');
    const first = (json['estrategias'] as unknown[])[0] as Record<string, unknown>;
    expect(first['tese']).toBe('tese');
    expect(first['criterios']).toHaveLength(1);
  });

  it('trades/snapshots/decisions CSV têm cabeçalho e linhas', () => {
    const detail = {
      ...summary(),
      tradeHistory: [
        {
          id: 't1',
          asset: 'BTC',
          window: '5m',
          marketSlug: 'btc-5m-x',
          outcome: 'UP',
          side: 'BUY',
          shares: 10,
          price: 0.6,
          costUsd: 6,
          proceedsUsd: 10,
          pnlUsd: 4,
          fairPAtEntry: 0.65,
          model: 'har',
          resolvedUp: true,
          settledAt: '2026-01-02T00:00:00.000Z',
          createdAt: '2026-01-01T00:00:00.000Z',
        },
      ],
      snapshots: [
        {
          id: 's1',
          equity: 1100,
          cash: 1100,
          pnlUsd: 100,
          drawdown: 1,
          brier: 0.2,
          trades: 5,
          createdAt: '2026-01-01T00:00:00.000Z',
        },
      ],
      decisions: [
        {
          id: 'd1',
          asset: 'BTC',
          window: '5m',
          marketSlug: 'btc-5m-x',
          action: 'BUY_UP',
          confidence: 0.7,
          sizePct: 0.01,
          reason: 'edge; bom',
          raw: null,
          promptVersion: 1,
          tokensIn: 100,
          tokensOut: 20,
          createdAt: '2026-01-01T00:00:00.000Z',
        },
      ],
      openPositions: [],
    } as unknown as AgentDetail;
    expect(tradesCsv(detail.tradeHistory).split('\n')[0]).toContain('mercado;lado;cotas');
    expect(snapshotsCsv(detail.snapshots)).toContain('saldo;caixa');
    expect(decisionsCsv(detail.decisions)).toContain('"edge; bom"');
    const full = agentExportJson(detail, 'all') as Record<string, unknown>;
    expect(full['operacoes']).toHaveLength(1);
    expect((agentExportJson(detail, 'trades') as Record<string, unknown>)['decisoes']).toBeUndefined();
  });
});
