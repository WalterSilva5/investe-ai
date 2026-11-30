import { NotFoundException } from '@nestjs/common';
import {
  Prisma,
  PredictionAgent,
  PredictionAgentSnapshot,
  PredictionAgentTrade,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  AGENT_INITIAL_BANKROLL,
  AGENT_PRESETS,
  DEFAULT_AGENT_CONFIG,
} from './agent.config';
import { AgentsService } from './agents.service';

const TENANT = 'tenant-1';
const NOW = new Date('2026-01-15T12:00:00.000Z');

let seq = 0;

function agentRow(
  overrides: Partial<PredictionAgent> & { id: string },
): PredictionAgent {
  return {
    tenantId: TENANT,
    name: `Agente ${overrides.id}`,
    kind: 'quant',
    status: 'ACTIVE',
    prompt: 'tese base',
    config: { ...DEFAULT_AGENT_CONFIG } as unknown as Prisma.JsonValue,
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
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  } as PredictionAgent;
}

function tradeRow(
  overrides: Partial<PredictionAgentTrade> & { agentId: string },
): PredictionAgentTrade {
  seq += 1;
  return {
    id: `trade-${seq}`,
    tenantId: TENANT,
    asset: 'BTC',
    window: '5m',
    marketSlug: 'btc-updown-5m-1',
    outcome: 'UP',
    side: 'BUY',
    shares: 100,
    price: 0.6,
    costUsd: 60,
    proceedsUsd: null,
    pnlUsd: null,
    holdSeconds: null,
    fairPAtEntry: 0.7,
    model: 'har',
    pricePaid: 0.6,
    resolvedUp: null,
    settledAt: null,
    createdAt: new Date(NOW.getTime() + seq * 1000),
    ...overrides,
  } as PredictionAgentTrade;
}

function settleRow(
  agentId: string,
  pnlUsd: number,
  options: { slug?: string; fairP?: number; createdAt?: Date } = {},
): PredictionAgentTrade {
  return tradeRow({
    agentId,
    marketSlug: options.slug ?? 'btc-updown-5m-1',
    side: 'SETTLE',
    price: 1,
    costUsd: 10,
    proceedsUsd: 10 + pnlUsd,
    pnlUsd,
    fairPAtEntry: options.fairP ?? 0.9,
    resolvedUp: true,
    settledAt: NOW,
    ...(options.createdAt ? { createdAt: options.createdAt } : {}),
  });
}

function createPrismaMock() {
  return {
    predictionAgent: {
      count: jest.fn().mockResolvedValue(0),
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(null),
      findUnique: jest.fn().mockResolvedValue(null),
      create: jest.fn(),
      update: jest.fn(),
      aggregate: jest.fn().mockResolvedValue({ _max: { generation: null } }),
    },
    predictionAgentTrade: { findMany: jest.fn().mockResolvedValue([]) },
    predictionAgentSnapshot: {
      findFirst: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn().mockResolvedValue({}),
    },
    predictionAgentDecision: {
      findMany: jest.fn().mockResolvedValue([]),
      upsert: jest.fn().mockResolvedValue({}),
    },
    predictionEvolution: { findFirst: jest.fn().mockResolvedValue(null) },
  };
}

describe('AgentsService', () => {
  let prisma: ReturnType<typeof createPrismaMock>;
  let service: AgentsService;

  beforeEach(() => {
    seq = 0;
    prisma = createPrismaMock();
    service = new AgentsService(prisma as unknown as PrismaService);
  });

  describe('ensureSeeded', () => {
    it('cria um agente por preset com carteira e snapshot iniciais', async () => {
      let created = 0;
      prisma.predictionAgent.create.mockImplementation(async ({ data }) =>
        agentRow({ id: `agent-${++created}`, ...data }),
      );

      await service.ensureSeeded(TENANT);

      expect(prisma.predictionAgent.create).toHaveBeenCalledTimes(AGENT_PRESETS.length);
      expect(prisma.predictionAgentSnapshot.create).toHaveBeenCalledTimes(
        AGENT_PRESETS.length,
      );

      const first = prisma.predictionAgent.create.mock.calls[0][0].data;
      expect(first).toMatchObject({
        tenantId: TENANT,
        name: AGENT_PRESETS[0].name,
        kind: AGENT_PRESETS[0].kind,
        status: 'ACTIVE',
        generation: 1,
        parentId: null,
        initialBankroll: AGENT_INITIAL_BANKROLL,
        cash: AGENT_INITIAL_BANKROLL,
        equity: AGENT_INITIAL_BANKROLL,
        peakEquity: AGENT_INITIAL_BANKROLL,
      });

      const snapshot = prisma.predictionAgentSnapshot.create.mock.calls[0][0].data;
      expect(snapshot).toMatchObject({
        agentId: 'agent-1',
        equity: AGENT_INITIAL_BANKROLL,
        cash: AGENT_INITIAL_BANKROLL,
        pnlUsd: 0,
        drawdown: 0,
        trades: 0,
      });
    });

    it('não duplica quando o tenant já tem agentes', async () => {
      prisma.predictionAgent.count.mockResolvedValue(3);

      await service.ensureSeeded(TENANT);

      expect(prisma.predictionAgent.create).not.toHaveBeenCalled();
      expect(prisma.predictionAgentSnapshot.create).not.toHaveBeenCalled();
    });
  });

  describe('recompute', () => {
    it('recalcula caixa/equity/PnL/Brier a partir de BUY + SETTLE', async () => {
      const agent = agentRow({ id: 'agent-1' });
      prisma.predictionAgent.findUnique.mockResolvedValue(agent);
      prisma.predictionAgentTrade.findMany.mockResolvedValue([
        tradeRow({ agentId: agent.id, id: 'buy-1' }),
        tradeRow({
          agentId: agent.id,
          id: 'settle-1',
          side: 'SETTLE',
          shares: 100,
          price: 1,
          costUsd: 60,
          proceedsUsd: 100,
          pnlUsd: 40,
          fairPAtEntry: 0.7,
          resolvedUp: true,
          settledAt: NOW,
        }),
        // Posição ainda aberta: 25 USD saem do caixa mas não do equity.
        tradeRow({
          agentId: agent.id,
          id: 'buy-2',
          marketSlug: 'btc-updown-5m-2',
          shares: 50,
          price: 0.5,
          costUsd: 25,
        }),
      ]);
      prisma.predictionAgent.update.mockImplementation(async ({ data }) =>
        agentRow({ ...agent, ...data }),
      );

      const summary = await service.recompute(agent.id);

      const data = prisma.predictionAgent.update.mock.calls[0][0].data;
      expect(data).toMatchObject({
        cash: 1015,
        equity: 1040,
        peakEquity: 1040,
        realizedPnl: 40,
        tradesCount: 2,
        settledCount: 1,
        wins: 1,
        losses: 0,
        brierSum: 0.09,
        brierCount: 1,
      });
      expect(data).not.toHaveProperty('lastRunAt');

      expect(summary.equity).toBe(1040);
      expect(summary.pnlUsd).toBe(40);
      expect(summary.roiPct).toBe(4);
      expect(summary.brier).toBe(0.09);
      expect(summary.openCostUsd).toBe(25);
      expect(summary.readiness.ready).toBe(false);
    });
  });

  describe('list e champion', () => {
    it('champion usa o score robusto e não promove um trade sortudo', async () => {
      const veteran = agentRow({ id: 'veteran', name: 'Veterano' });
      const upstart = agentRow({ id: 'upstart', name: 'Novato' });
      prisma.predictionAgent.count.mockResolvedValue(2);
      prisma.predictionAgent.findMany.mockResolvedValue([veteran, upstart]);

      const trades: PredictionAgentTrade[] = [];
      for (let i = 0; i < 20; i += 1) {
        trades.push(
          settleRow(veteran.id, 5, {
            slug: `btc-updown-5m-v${i}`,
            createdAt: new Date(NOW.getTime() + i * 60_000),
          }),
        );
      }
      trades.push(
        settleRow(upstart.id, 300, {
          slug: 'btc-updown-5m-u1',
          fairP: 1,
          createdAt: new Date(NOW.getTime() + 3_600_000),
        }),
      );
      prisma.predictionAgentTrade.findMany.mockResolvedValue(trades);

      const agents = await service.list(TENANT);
      expect(agents).toHaveLength(2);
      expect(agents.find((agent) => agent.id === veteran.id)?.score).toBeGreaterThan(
        agents.find((agent) => agent.id === upstart.id)?.score ?? 0,
      );

      const champion = await service.champion(TENANT);
      expect(champion?.id).toBe(veteran.id);
    });

    it('sem amostra mínima, champion cai no melhor score ativo', async () => {
      const short = agentRow({ id: 'short' });
      const zero = agentRow({ id: 'zero' });
      prisma.predictionAgent.count.mockResolvedValue(2);
      prisma.predictionAgent.findMany.mockResolvedValue([short, zero]);
      prisma.predictionAgentTrade.findMany.mockResolvedValue([
        settleRow(short.id, 100, { slug: 'btc-updown-5m-s1' }),
      ]);

      const champion = await service.champion(TENANT);
      expect(champion?.id).toBe(short.id);
    });

    it('retorna null quando nenhum agente está ativo', async () => {
      prisma.predictionAgent.count.mockResolvedValue(1);
      prisma.predictionAgent.findMany.mockResolvedValue([
        agentRow({ id: 'retired', status: 'RETIRED' }),
      ]);

      await expect(service.champion(TENANT)).resolves.toBeNull();
    });
  });

  describe('detail', () => {
    it('lança NotFound quando o agente é de outro tenant', async () => {
      prisma.predictionAgent.findFirst.mockResolvedValue(null);

      await expect(service.detail('other-tenant', 'agent-x')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('enriquece posições abertas com asset/window da trade de compra', async () => {
      const agent = agentRow({ id: 'agent-1' });
      prisma.predictionAgent.findFirst.mockResolvedValue(agent);
      prisma.predictionAgentTrade.findMany.mockResolvedValue([
        tradeRow({
          agentId: agent.id,
          asset: 'ETH',
          window: '15m',
          marketSlug: 'eth-updown-15m-1',
        }),
      ]);

      const detail = await service.detail(TENANT, agent.id);

      expect(detail.openPositions).toEqual([
        expect.objectContaining({
          asset: 'ETH',
          window: '15m',
          marketSlug: 'eth-updown-15m-1',
          outcome: 'UP',
          shares: 100,
        }),
      ]);
      expect(detail.tradeHistory).toHaveLength(1);
    });
  });

  describe('create e createChild', () => {
    it('create usa o preset escolhido e snapshot inicial', async () => {
      prisma.predictionAgent.create.mockImplementation(async ({ data }) =>
        agentRow({ id: 'agent-new', ...data }),
      );

      const summary = await service.create(TENANT, { presetId: 'conservative' });

      expect(prisma.predictionAgent.create).toHaveBeenCalledTimes(1);
      const data = prisma.predictionAgent.create.mock.calls[0][0].data;
      expect(data).toMatchObject({
        name: AGENT_PRESETS.find((preset) => preset.id === 'conservative')?.name,
        kind: 'quant',
        status: 'ACTIVE',
        generation: 1,
        initialBankroll: AGENT_INITIAL_BANKROLL,
        cash: AGENT_INITIAL_BANKROLL,
      });
      expect(summary.config.edgeThreshold).toBe(0.04);
      expect(summary.equity).toBe(AGENT_INITIAL_BANKROLL);
    });

    it('createChild incrementa generation, herda kind/banca e aponta o pai', async () => {
      const parent = agentRow({
        id: 'parent-1',
        kind: 'llm',
        generation: 3,
        initialBankroll: 500,
        cash: 450,
        equity: 520,
        peakEquity: 540,
      });
      prisma.predictionAgent.findFirst.mockResolvedValue(parent);
      prisma.predictionAgent.create.mockImplementation(async ({ data }) =>
        agentRow({ id: 'child-1', ...data }),
      );

      const child = await service.createChild(TENANT, parent.id, {
        name: 'Filho da geração 4',
        prompt: 'nova tese',
        config: { riskPct: 3.5 },
      });

      const data = prisma.predictionAgent.create.mock.calls[0][0].data;
      expect(data).toMatchObject({
        tenantId: TENANT,
        name: 'Filho da geração 4',
        kind: 'llm',
        status: 'ACTIVE',
        generation: 4,
        parentId: parent.id,
        initialBankroll: 500,
        cash: 500,
        equity: 500,
        peakEquity: 500,
      });
      expect(child.generation).toBe(4);
      expect(child.parentId).toBe(parent.id);
      expect(child.initialBankroll).toBe(500);
      expect(child.config.riskPct).toBe(3.5);
      expect(child.equity).toBe(500);
    });
  });

  describe('update', () => {
    it('normaliza a config e valida o status', async () => {
      const agent = agentRow({ id: 'agent-1' });
      prisma.predictionAgent.findFirst.mockResolvedValue(agent);
      prisma.predictionAgent.update.mockImplementation(async ({ data }) =>
        agentRow({ ...agent, ...data }),
      );

      const summary = await service.update(TENANT, agent.id, {
        status: 'PAUSED',
        config: { riskPct: 99, assets: ['BTC', 'DOGE' as never] },
      });

      const data = prisma.predictionAgent.update.mock.calls[0][0].data;
      expect(data.status).toBe('PAUSED');
      expect(summary.status).toBe('PAUSED');
      expect(summary.config.riskPct).toBe(10);
      expect(summary.config.assets).toEqual(['BTC']);

      await expect(
        service.update(TENANT, agent.id, { status: 'UNKNOWN' as never }),
      ).rejects.toThrow();
    });
  });

  describe('maybeSnapshot', () => {
    it('grava snapshot com o ledger quando não há snapshot recente', async () => {
      const agent = agentRow({ id: 'agent-1' });
      prisma.predictionAgent.findUnique.mockResolvedValue(agent);
      prisma.predictionAgentTrade.findMany.mockResolvedValue([
        tradeRow({
          agentId: agent.id,
          shares: 100,
          price: 0.1,
          costUsd: 10,
          fairPAtEntry: 0.4,
        }),
        settleRow(agent.id, 25, { slug: 'btc-updown-5m-1' }),
      ]);

      await service.maybeSnapshot(agent.id);

      expect(prisma.predictionAgentSnapshot.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          agentId: agent.id,
          equity: 1025,
          pnlUsd: 25,
          drawdown: 0,
          trades: 1,
        }),
      });
    });

    it('respeita o intervalo de 5 minutos', async () => {
      prisma.predictionAgentSnapshot.findFirst.mockResolvedValue({
        id: 'snap-1',
        agentId: 'agent-1',
        equity: 1000,
        cash: 1000,
        pnlUsd: 0,
        drawdown: 0,
        brier: null,
        trades: 0,
        createdAt: new Date(Date.now() - 60_000),
      } as PredictionAgentSnapshot);

      await service.maybeSnapshot('agent-1');

      expect(prisma.predictionAgentTrade.findMany).not.toHaveBeenCalled();
      expect(prisma.predictionAgentSnapshot.create).not.toHaveBeenCalled();
    });
  });

  describe('recordDecision', () => {
    it('faz upsert por agentId+marketSlug e marca lastDecisionAt', async () => {
      await service.recordDecision({
        agentId: 'agent-1',
        tenantId: TENANT,
        asset: 'BTC',
        window: '5m',
        marketSlug: 'btc-updown-5m-1',
        action: 'BUY_UP',
        confidence: 0.72,
        reason: 'edge claro',
        promptVersion: 2,
      });

      expect(prisma.predictionAgentDecision.upsert).toHaveBeenCalledWith({
        where: {
          agentId_marketSlug: { agentId: 'agent-1', marketSlug: 'btc-updown-5m-1' },
        },
        create: expect.objectContaining({
          agentId: 'agent-1',
          tenantId: TENANT,
          action: 'BUY_UP',
          confidence: 0.72,
          promptVersion: 2,
        }),
        update: expect.objectContaining({ action: 'BUY_UP', promptVersion: 2 }),
      });
      expect(prisma.predictionAgent.update).toHaveBeenCalledWith({
        where: { id: 'agent-1' },
        data: { lastDecisionAt: expect.any(Date) },
      });
    });
  });

  describe('overview e evolution', () => {
    it('monta overview com campeão, geração e totais', async () => {
      const agent = agentRow({ id: 'agent-1' });
      prisma.predictionAgent.count.mockResolvedValue(1);
      prisma.predictionAgent.findMany.mockResolvedValue([agent]);
      prisma.predictionAgentTrade.findMany.mockResolvedValue([
        tradeRow({
          agentId: agent.id,
          shares: 100,
          price: 0.1,
          costUsd: 10,
          fairPAtEntry: 0.4,
        }),
        settleRow(agent.id, 10, { slug: 'btc-updown-5m-1' }),
      ]);
      prisma.predictionAgent.aggregate.mockResolvedValue({ _max: { generation: 2 } });
      prisma.predictionEvolution.findFirst.mockResolvedValue({
        id: 'evo-1',
        tenantId: TENANT,
        generation: 2,
        kind: 'auto',
        summary: { championId: 'agent-1' },
        createdAt: NOW,
      });

      const overview = await service.overview(TENANT);

      expect(overview.champion?.id).toBe('agent-1');
      expect(overview.generation).toBe(2);
      expect(overview.evolution).toMatchObject({ id: 'evo-1', generation: 2, kind: 'auto' });
      expect(overview.totals).toEqual({ agents: 1, active: 1, settled: 1, trades: 1 });
    });

    it('latestGeneration devolve 0 sem agentes', async () => {
      prisma.predictionAgent.aggregate.mockResolvedValue({ _max: { generation: null } });
      await expect(service.latestGeneration(TENANT)).resolves.toBe(0);
    });
  });
});
