import { PredictionAgent } from '@prisma/client';

// @nestjs/schedule v12 é ESM puro; o Jest do projeto roda em CJS. O cron é
// irrelevante para os testes unitários do runner.
jest.mock('@nestjs/schedule', () => ({ Cron: () => () => undefined }));

import { AGENT_INITIAL_BANKROLL, normalizeConfig } from './agent.config';
import { AgentRunnerService } from './agent-runner.service';
import { AgentsService } from './agents.service';
import { AgentLlmService } from './agent-llm.service';
import { MarketRow, PolymarketService } from './polymarket.service';
import { PrismaService } from '../../prisma/prisma.service';

/**
 * Runner PAPER: as compras só usam preço real para simular o fill; o teste
 * fixa cash/risco, settlement idempotente, contrarian e o caminho LLM.
 */

function agentConfig(overrides: Record<string, unknown> = {}) {
  return normalizeConfig('quant', {
    assets: ['BTC'],
    windows: ['5m'],
    edgeThreshold: 0.02,
    feeBuffer: 0.01,
    maxEdge: 0.5,
    probShrink: 1,
    minShares: 10,
    maxShares: 100,
    riskPct: 2,
    minElapsedSec: 0,
    minPrice: 0.1,
    maxPrice: 0.9,
    maxTradesPerWindow: 1,
    contrarian: false,
    ...overrides,
  });
}

function rawAgent(overrides: Partial<PredictionAgent> = {}): PredictionAgent {
  return {
    id: 'agent-1',
    tenantId: 'tenant-1',
    name: 'Edge Hunter',
    kind: 'quant',
    status: 'ACTIVE',
    prompt: 'tese',
    config: agentConfig() as unknown as PredictionAgent['config'],
    generation: 1,
    parentId: null,
    initialBankroll: AGENT_INITIAL_BANKROLL,
    cash: AGENT_INITIAL_BANKROLL,
    equity: AGENT_INITIAL_BANKROLL,
    peakEquity: AGENT_INITIAL_BANKROLL,
    realizedPnl: 0,
    tradesCount: 0,
    settledCount: 0,
    wins: 0,
    losses: 0,
    brierSum: 0,
    brierCount: 0,
    lastRunAt: null,
    lastDecisionAt: null,
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-01T00:00:00Z'),
    ...overrides,
  } as PredictionAgent;
}

function marketRow(overrides: Partial<MarketRow> = {}): MarketRow {
  return {
    id: 'market-1',
    slug: 'btc-up-or-down-5m-1',
    eventTitle: 'BTC up or down',
    asset: 'BTC',
    window: '5m',
    endDate: new Date(Date.now() + 200_000).toISOString(),
    secondsLeft: 200,
    up: { tokenId: 'up-token', price: 0.4, fairP: 0.6, edge: 0.2, zScore: -1 },
    down: { tokenId: 'down-token', price: 0.6, fairP: 0.4, edge: -0.2, zScore: 1 },
    bookStatus: 'live',
    volume: 1_000,
    liquidity: 500,
    model: 'har',
    strike: 100_000,
    spot: 101_000,
    windowStart: new Date('2026-01-01T00:00:00Z').toISOString(),
    ...overrides,
  };
}

interface Harness {
  runner: AgentRunnerService;
  prisma: any;
  polymarket: { upDownMarkets: jest.Mock; book: jest.Mock };
  agents: { [key: string]: jest.Mock };
  llm: { decide: jest.Mock };
}

function setup(): Harness {
  let sequence = 0;
  const prisma = {
    predictionAgentTrade: {
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn((args: { data: Record<string, unknown> }) =>
        Promise.resolve({ id: `trade-${(sequence += 1)}`, ...args.data, createdAt: new Date() }),
      ),
    },
    predictionAgentDecision: { findMany: jest.fn().mockResolvedValue([]) },
    predictionAgent: { update: jest.fn().mockResolvedValue({}), groupBy: jest.fn() },
    tenant: { findMany: jest.fn() },
  };

  const polymarket = {
    upDownMarkets: jest.fn().mockResolvedValue([]),
    book: jest.fn().mockResolvedValue(null),
  };

  const agents = {
    activeAgents: jest.fn().mockResolvedValue([]),
    ensureSeeded: jest.fn().mockResolvedValue(undefined),
    recompute: jest.fn().mockResolvedValue({}),
    maybeSnapshot: jest.fn().mockResolvedValue(undefined),
    recordDecision: jest.fn().mockResolvedValue(undefined),
    list: jest.fn(),
    update: jest.fn(),
    createChild: jest.fn(),
    latestGeneration: jest.fn(),
    champion: jest.fn(),
    getRaw: jest.fn(),
  };

  const llm = { decide: jest.fn() };

  const runner = new AgentRunnerService(
    prisma as unknown as PrismaService,
    polymarket as unknown as PolymarketService,
    agents as unknown as AgentsService,
    llm as unknown as AgentLlmService,
  );

  return { runner, prisma, polymarket, agents, llm };
}

describe('AgentRunnerService', () => {
  it('compra quant respeita caixa/risco e cria BUY com o fill indicativo', async () => {
    const h = setup();
    h.agents.activeAgents.mockResolvedValue([rawAgent()]);
    h.polymarket.upDownMarkets.mockResolvedValue([marketRow()]);

    const result = await h.runner.run('tenant-1');

    expect(result).toMatchObject({ ran: 1, trades: 1, settled: 0, skipped: 0, errors: [] });
    expect(h.prisma.predictionAgentTrade.create).toHaveBeenCalledTimes(1);

    const data = h.prisma.predictionAgentTrade.create.mock.calls[0][0].data;
    expect(data).toMatchObject({
      agentId: 'agent-1',
      tenantId: 'tenant-1',
      asset: 'BTC',
      window: '5m',
      marketSlug: 'btc-up-or-down-5m-1',
      outcome: 'UP',
      side: 'BUY',
      // risco 2% de 1000 / 0.40 = 50 cotas (abaixo do teto de 100)
      shares: 50,
      price: 0.41, // 0.40 indicativo + 0.01 de spread (sem livro)
      costUsd: 20.5,
      fairPAtEntry: 0.6,
      model: 'har',
      pricePaid: 0.41,
    });

    expect(h.agents.recompute).toHaveBeenCalledWith('agent-1');
    expect(h.agents.maybeSnapshot).toHaveBeenCalledWith('agent-1');
    expect(h.prisma.predictionAgent.update).toHaveBeenCalledWith({
      where: { id: 'agent-1' },
      data: { lastRunAt: expect.any(Date) },
    });
  });

  it('ignora edge acima do teto para não comprar sinal overconfident', async () => {
    const h = setup();
    h.agents.activeAgents.mockResolvedValue([
      rawAgent({
        config: agentConfig({ maxEdge: 0.06, probShrink: 1 }) as unknown as PredictionAgent['config'],
      }),
    ]);
    h.polymarket.upDownMarkets.mockResolvedValue([marketRow()]);

    const result = await h.runner.run('tenant-1');

    expect(result.trades).toBe(0);
    expect(result.skipReasons.edge_alto).toBe(1);
    expect(h.prisma.predictionAgentTrade.create).not.toHaveBeenCalled();
  });

  it('liquida posição vencida com SETTLE e não duplica na rodada seguinte', async () => {
    const h = setup();
    const buy = {
      id: 'buy-1',
      agentId: 'agent-1',
      tenantId: 'tenant-1',
      asset: 'BTC',
      window: '5m',
      marketSlug: 'btc-up-or-down-5m-1',
      outcome: 'UP',
      side: 'BUY',
      shares: 100,
      price: 0.4,
      costUsd: 40,
      proceedsUsd: null,
      pnlUsd: null,
      holdSeconds: null,
      fairPAtEntry: 0.6,
      model: 'har',
      pricePaid: 0.4,
      resolvedUp: null,
      settledAt: null,
      createdAt: new Date(Date.now() - 600_000),
    };

    h.agents.activeAgents.mockResolvedValue([rawAgent()]);
    h.polymarket.upDownMarkets.mockResolvedValue([
      marketRow({
        secondsLeft: 0,
        spot: 101_000,
        strike: 100_000,
        up: { tokenId: 'up-token', price: 0.9, fairP: 0.9, edge: 0, zScore: -1 },
        down: { tokenId: 'down-token', price: 0.1, fairP: 0.1, edge: 0, zScore: 1 },
      }),
    ]);
    h.prisma.predictionAgentTrade.findMany.mockResolvedValueOnce([buy]);

    const first = await h.runner.run('tenant-1');

    expect(first).toMatchObject({ ran: 1, trades: 0, settled: 1, errors: [] });
    expect(h.prisma.predictionAgentTrade.create).toHaveBeenCalledTimes(1);
    const settle = h.prisma.predictionAgentTrade.create.mock.calls[0][0].data;
    expect(settle).toMatchObject({
      side: 'SETTLE',
      outcome: 'UP',
      shares: 100,
      price: 1,
      costUsd: 40,
      proceedsUsd: 100,
      pnlUsd: 60,
      fairPAtEntry: 0.6,
      resolvedUp: true,
    });
    expect(settle.settledAt).toBeInstanceOf(Date);
    expect(settle.holdSeconds).toBeGreaterThanOrEqual(599);

    // Segunda rodada: a SETTLE já existe no histórico; nada é criado de novo.
    const settleRow = {
      ...buy,
      id: 'settle-1',
      side: 'SETTLE',
      price: 1,
      proceedsUsd: 100,
      pnlUsd: 60,
      resolvedUp: true,
      settledAt: new Date(),
    };
    h.prisma.predictionAgentTrade.findMany.mockResolvedValueOnce([buy, settleRow]);
    h.prisma.predictionAgentTrade.create.mockClear();

    const second = await h.runner.run('tenant-1');

    expect(second.settled).toBe(0);
    expect(h.prisma.predictionAgentTrade.create).not.toHaveBeenCalled();
  });

  it('contrarian inverte o lado do edge e compra o outcome carregado', async () => {
    const h = setup();
    h.agents.activeAgents.mockResolvedValue([
      rawAgent({ config: agentConfig({ contrarian: true }) as unknown as PredictionAgent['config'] }),
    ]);
    h.polymarket.upDownMarkets.mockResolvedValue([
      marketRow({
        up: { tokenId: 'up-token', price: 0.72, fairP: 0.5, edge: -0.22, zScore: 1 },
        down: { tokenId: 'down-token', price: 0.28, fairP: 0.5, edge: 0.22, zScore: -1 },
      }),
    ]);

    const result = await h.runner.run('tenant-1');

    expect(result.trades).toBe(1);
    const data = h.prisma.predictionAgentTrade.create.mock.calls[0][0].data;
    // O edge "normal" estaria em DOWN; contrário compra UP por estar descontado.
    expect(data.outcome).toBe('UP');
    // risco 2% de 1000 / 0.72 = 27 cotas
    expect(data.shares).toBe(27);
    expect(data.price).toBeCloseTo(0.73, 4);
  });

  it('LLM registra HOLD e não abre posição', async () => {
    const h = setup();
    h.agents.activeAgents.mockResolvedValue([
      rawAgent({
        kind: 'llm',
        config: normalizeConfig('llm', {
          assets: ['BTC'],
          windows: ['5m'],
          minConfidence: 0.6,
        }) as unknown as PredictionAgent['config'],
      }),
    ]);
    h.polymarket.upDownMarkets.mockResolvedValue([marketRow()]);
    h.llm.decide.mockResolvedValue({
      action: 'HOLD',
      confidence: 0.9,
      sizePct: 0.2,
      reason: 'sem assimetria clara',
      raw: '{"action":"HOLD"}',
      promptVersion: 1,
      tokensIn: 120,
      tokensOut: 20,
    });

    const result = await h.runner.run('tenant-1');

    expect(result.ran).toBe(1);
    expect(result.trades).toBe(0);
    expect(h.agents.recordDecision).toHaveBeenCalledWith(
      expect.objectContaining({
        agentId: 'agent-1',
        tenantId: 'tenant-1',
        marketSlug: 'btc-up-or-down-5m-1',
        action: 'HOLD',
        confidence: 0.9,
        promptVersion: 1,
        tokensIn: 120,
        tokensOut: 20,
      }),
    );
    expect(h.prisma.predictionAgentTrade.create).not.toHaveBeenCalled();
  });

  it('LLM com confiança suficiente compra o lado decidido', async () => {
    const h = setup();
    h.agents.activeAgents.mockResolvedValue([
      rawAgent({
        kind: 'llm',
        config: normalizeConfig('llm', {
          assets: ['BTC'],
          windows: ['5m'],
          minConfidence: 0.6,
          maxShares: 100,
          riskPct: 2,
          minPrice: 0.1,
          maxPrice: 0.9,
        }) as unknown as PredictionAgent['config'],
      }),
    ]);
    h.polymarket.upDownMarkets.mockResolvedValue([marketRow()]);
    h.llm.decide.mockResolvedValue({
      action: 'BUY_DOWN',
      confidence: 0.75,
      sizePct: 0.5,
      reason: 'mercado ainda não precificou',
      raw: '{}',
      promptVersion: 1,
      tokensIn: 100,
      tokensOut: 30,
    });

    const result = await h.runner.run('tenant-1');

    expect(result.trades).toBe(1);
    const data = h.prisma.predictionAgentTrade.create.mock.calls[0][0].data;
    expect(data.outcome).toBe('DOWN');
    // 50 cotas desejadas, mas o risco de 2% limita a 33 (20 / 0.60)
    expect(data.shares).toBe(33);
    expect(h.agents.recordDecision).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'BUY_DOWN', confidence: 0.75 }),
    );
  });

  it('busca o snapshot de mercado uma única vez para vários agentes', async () => {
    const h = setup();
    h.agents.activeAgents.mockResolvedValue([
      rawAgent({ id: 'agent-1', name: 'A' }),
      rawAgent({ id: 'agent-2', name: 'B' }),
    ]);
    h.polymarket.upDownMarkets.mockResolvedValue([marketRow()]);

    const result = await h.runner.run('tenant-1');

    expect(result.ran).toBe(2);
    expect(h.polymarket.upDownMarkets).toHaveBeenCalledTimes(1);
  });

  it('autoRunAll semeia via carteiras quando ainda não há agentes ativos', async () => {
    const h = setup();
    const previousDesktop = process.env.WSI_DESKTOP;
    process.env.WSI_DESKTOP = 'lite';
    h.prisma.predictionAgent.groupBy.mockResolvedValue([]);
    h.prisma.tenant.findMany.mockResolvedValue([{ id: 'tenant-1' }]);
    const run = jest.spyOn(h.runner, 'run').mockResolvedValue({
      ran: 0,
      trades: 0,
      settled: 0,
      skipped: 0,
      errors: [],
      skipReasons: {},
    });

    try {
      await h.runner.autoRunAll();
    } finally {
      if (previousDesktop === undefined) delete process.env.WSI_DESKTOP;
      else process.env.WSI_DESKTOP = previousDesktop;
    }

    // Mesmo no modo lite, só tenants com carteira são semeados.
    expect(h.prisma.tenant.findMany).toHaveBeenCalledWith({
      where: { portfolios: { some: {} } },
      select: { id: true },
    });
    expect(run).toHaveBeenCalledWith('tenant-1');
  });

  it('autoRunAll usa os tenants com agentes ativos e carteira', async () => {
    const h = setup();
    h.prisma.predictionAgent.groupBy.mockResolvedValue([{ tenantId: 'tenant-2' }]);
    h.prisma.tenant.findMany.mockResolvedValue([{ id: 'tenant-2' }]);
    const run = jest.spyOn(h.runner, 'run').mockResolvedValue({
      ran: 0,
      trades: 0,
      settled: 0,
      skipped: 0,
      errors: [],
      skipReasons: {},
    });

    await h.runner.autoRunAll();

    expect(h.prisma.tenant.findMany).toHaveBeenCalledWith({
      where: { id: { in: ['tenant-2'] }, portfolios: { some: {} } },
      select: { id: true },
    });
    expect(run).toHaveBeenCalledWith('tenant-2');
  });
});
