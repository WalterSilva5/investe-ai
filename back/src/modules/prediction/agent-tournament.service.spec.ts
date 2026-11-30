import { normalizeConfig } from './agent.config';

// @nestjs/schedule v12 é ESM puro; o Jest do projeto roda em CJS.
jest.mock('@nestjs/schedule', () => ({ Cron: () => () => undefined }));

import { AgentTournamentService } from './agent-tournament.service';
import { AgentsService } from './agents.service';
import { AgentRunnerService } from './agent-runner.service';
import { AgentEvolutionService } from './agent-evolution.service';
import { AgentSummary } from './agent.types';
import { PrismaService } from '../../prisma/prisma.service';

function summary(overrides: Partial<AgentSummary> = {}): AgentSummary {
  return {
    id: 'a1',
    tenantId: 'tenant-1',
    name: 'Alpha',
    kind: 'quant',
    status: 'ACTIVE',
    generation: 1,
    parentId: null,
    prompt: 'tese',
    config: normalizeConfig('quant'),
    initialBankroll: 1000,
    cash: 1000,
    equity: 1100,
    openCostUsd: 0,
    pnlUsd: 100,
    roiPct: 10,
    trades: 30,
    settled: 30,
    wins: 18,
    losses: 12,
    winRatePct: 60,
    brier: 0.22,
    drawdownPct: 4,
    score: 10,
    readiness: { ready: false, checks: [] },
    lastRunAt: null,
    lastDecisionAt: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function session(overrides: Record<string, unknown> = {}) {
  const now = Date.now();
  return {
    id: 's1',
    tenantId: 'tenant-1',
    status: 'RUNNING',
    durationMin: 30,
    startedAt: new Date(now - 60_000),
    endsAt: new Date(now + 30 * 60_000),
    endedAt: null,
    cycles: 0,
    trades: 0,
    settled: 0,
    bestAgentId: null,
    foundAgentId: null,
    foundKind: null,
    autoLoop: false,
    loopGeneration: 1,
    maxGenerations: 1,
    parentRunId: null,
    summary: null,
    createdAt: new Date(now - 60_000),
    updatedAt: new Date(now - 60_000),
    ...overrides,
  };
}

function setup() {
  const prisma = {
    predictionTournamentRun: {
      findFirst: jest.fn().mockResolvedValue(null),
      findUnique: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn(),
      update: jest.fn().mockResolvedValue({}),
    },
  };
  const agents = {
    list: jest.fn().mockResolvedValue([]),
    champion: jest.fn().mockResolvedValue(null),
  };
  const runner = { run: jest.fn() };
  const evolution = {
    run: jest.fn().mockResolvedValue({
      generation: 2,
      retired: [],
      created: [],
      champion: null,
    }),
  };
  const service = new AgentTournamentService(
    prisma as unknown as PrismaService,
    agents as unknown as AgentsService,
    runner as unknown as AgentRunnerService,
    evolution as unknown as AgentEvolutionService,
  );
  return { service, prisma, agents, runner, evolution };
}

describe('AgentTournamentService', () => {
  it('inicia uma busca RUNNING com duração limitada', async () => {
    const h = setup();
    const created = session();
    h.prisma.predictionTournamentRun.create.mockResolvedValue(created);
    h.agents.list.mockResolvedValue([summary()]);
    const tick = jest.spyOn(h.service, 'tick').mockResolvedValue();

    const result = await h.service.start('tenant-1', 30);

    expect(result.status).toBe('RUNNING');
    expect(result.durationMin).toBe(30);
    expect(h.prisma.predictionTournamentRun.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'RUNNING', durationMin: 30 }),
      }),
    );
    expect(tick).toHaveBeenCalledWith('s1');
  });

  it('reaproveita a busca ativa em vez de abrir outra', async () => {
    const h = setup();
    const active = session();
    h.prisma.predictionTournamentRun.findFirst.mockResolvedValue(active);
    h.agents.list.mockResolvedValue([summary()]);

    const result = await h.service.start('tenant-1', 30);

    expect(result.id).toBe('s1');
    expect(h.prisma.predictionTournamentRun.create).not.toHaveBeenCalled();
  });

  it('expira sem rodar quando o prazo já passou', async () => {
    const h = setup();
    const expired = session({ endsAt: new Date(Date.now() - 1_000) });
    h.prisma.predictionTournamentRun.findUnique.mockResolvedValue(expired);

    await h.service.tick('s1');

    expect(h.runner.run).not.toHaveBeenCalled();
    expect(h.prisma.predictionTournamentRun.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'EXPIRED' }) }),
    );
  });

  it('encerra como FOUND quando encontra agente promissor', async () => {
    const h = setup();
    const active = session();
    h.prisma.predictionTournamentRun.findUnique.mockResolvedValue(active);
    h.runner.run.mockResolvedValue({
      ran: 3,
      trades: 2,
      settled: 1,
      skipped: 4,
      errors: [],
      skipReasons: {},
    });
    const promising = summary({ settled: 25, roiPct: 8, brier: 0.21, drawdownPct: 5 });
    h.agents.list.mockResolvedValue([promising]);
    h.agents.champion.mockResolvedValue(promising);

    await h.service.tick('s1');

    expect(h.prisma.predictionTournamentRun.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'FOUND',
          foundAgentId: 'a1',
          foundKind: 'promising',
        }),
      }),
    );
  });

  it('continua RUNNING quando ninguém é promissor e o prazo não acabou', async () => {
    const h = setup();
    const active = session();
    h.prisma.predictionTournamentRun.findUnique.mockResolvedValue(active);
    h.runner.run.mockResolvedValue({
      ran: 3,
      trades: 1,
      settled: 0,
      skipped: 2,
      errors: [],
      skipReasons: {},
    });
    h.agents.list.mockResolvedValue([
      summary({ settled: 5, roiPct: -2, brier: 0.3, drawdownPct: 25 }),
    ]);
    h.agents.champion.mockResolvedValue(
      summary({ settled: 5, roiPct: -2, brier: 0.3, drawdownPct: 25 }),
    );

    await h.service.tick('s1');

    expect(h.prisma.predictionTournamentRun.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          cycles: { increment: 1 },
          trades: { increment: 1 },
        }),
      }),
    );
  });

  it('ao expirar com autoLoop evolui e abre a próxima geração', async () => {
    const h = setup();
    const expired = session({
      endsAt: new Date(Date.now() - 1_000),
      autoLoop: true,
      loopGeneration: 1,
      maxGenerations: 2,
    });
    const next = session({
      id: 's2',
      autoLoop: true,
      loopGeneration: 2,
      maxGenerations: 2,
    });
    h.prisma.predictionTournamentRun.findUnique
      .mockResolvedValueOnce(expired)
      .mockResolvedValueOnce(null);
    h.prisma.predictionTournamentRun.create.mockResolvedValue(next);

    await h.service.tick('s1');

    expect(h.evolution.run).toHaveBeenCalledWith('tenant-1', 'auto');
    expect(h.prisma.predictionTournamentRun.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          autoLoop: true,
          loopGeneration: 2,
          maxGenerations: 2,
          parentRunId: 's1',
        }),
      }),
    );
  });

  it('para manualmente como STOPPED', async () => {
    const h = setup();
    const active = session();
    h.prisma.predictionTournamentRun.findFirst.mockResolvedValue(active);
    h.prisma.predictionTournamentRun.findUnique.mockResolvedValue(
      session({ status: 'STOPPED', endedAt: new Date() }),
    );
    h.agents.list.mockResolvedValue([summary()]);

    const result = await h.service.stop('tenant-1');

    expect(result?.status).toBe('STOPPED');
    expect(h.prisma.predictionTournamentRun.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'STOPPED' }) }),
    );
  });

  it('autoTick só olha sessões em RUNNING', async () => {
    const h = setup();
    h.prisma.predictionTournamentRun.findMany.mockResolvedValue([{ id: 's1' }]);
    const tick = jest.spyOn(h.service, 'tick').mockResolvedValue();
    const previous = process.env.PREDICTION_AGENTS_AUTO;
    process.env.PREDICTION_AGENTS_AUTO = 'true';

    try {
      await h.service.autoTick();
    } finally {
      if (previous === undefined) delete process.env.PREDICTION_AGENTS_AUTO;
      else process.env.PREDICTION_AGENTS_AUTO = previous;
    }

    expect(h.prisma.predictionTournamentRun.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { status: 'RUNNING' } }),
    );
    expect(tick).toHaveBeenCalledWith('s1');
  });
});
