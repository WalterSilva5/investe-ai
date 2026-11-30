import { normalizeConfig } from './agent.config';

// @nestjs/schedule v12 é ESM puro; o Jest do projeto roda em CJS. O cron é
// irrelevante para os testes unitários da evolução.
jest.mock('@nestjs/schedule', () => ({ Cron: () => () => undefined }));

import { AgentEvolutionService } from './agent-evolution.service';
import { AgentsService } from './agents.service';
import { AgentSummary } from './agent.types';
import { PrismaService } from '../../prisma/prisma.service';

/**
 * Evolução do torneio: amostra mínima, aposentadoria do pior terço, mutação dos
 * vencedores e congelamento quando o campeão fica pronto para avaliação real.
 */

function summary(overrides: Partial<AgentSummary> = {}): AgentSummary {
  return {
    id: 'a1',
    tenantId: 'tenant-1',
    name: 'Alpha',
    kind: 'quant',
    status: 'ACTIVE',
    generation: 1,
    parentId: null,
    prompt: 'tese original',
    config: normalizeConfig('quant'),
    initialBankroll: 1000,
    cash: 1000,
    equity: 1100,
    openCostUsd: 0,
    pnlUsd: 100,
    roiPct: 10,
    trades: 30,
    settled: 30,
    wins: 16,
    losses: 14,
    winRatePct: 53.33,
    brier: 0.22,
    drawdownPct: 4,
    score: 12,
    readiness: { ready: false, checks: [] },
    lastRunAt: null,
    lastDecisionAt: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

interface Harness {
  service: AgentEvolutionService;
  prisma: any;
  agents: { [key: string]: jest.Mock };
}

function setup(): Harness {
  const prisma = {
    predictionEvolution: {
      create: jest.fn().mockResolvedValue({}),
      findFirst: jest.fn().mockResolvedValue(null),
    },
    predictionAgent: {
      groupBy: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(null),
    },
    predictionAgentTrade: { findMany: jest.fn().mockResolvedValue([]) },
  };

  const agents = {
    list: jest.fn().mockResolvedValue([]),
    latestGeneration: jest.fn().mockResolvedValue(1),
    champion: jest.fn().mockResolvedValue(null),
    update: jest.fn().mockResolvedValue(summary()),
    createChild: jest.fn(),
  };

  const service = new AgentEvolutionService(
    prisma as unknown as PrismaService,
    agents as unknown as AgentsService,
  );

  return { service, prisma, agents };
}

describe('AgentEvolutionService', () => {
  it('não evolui com menos de 2 agentes com 20+ liquidações', async () => {
    const h = setup();
    const one = summary({ id: 'a1', settled: 25 });
    h.agents.list.mockResolvedValue([one, summary({ id: 'a2', settled: 5 })]);
    h.agents.champion.mockResolvedValue(one);

    const result = await h.service.run('tenant-1');

    expect(result.skipped).toBe('amostra insuficiente (mín. 20 liquidações por agente)');
    expect(result.generation).toBe(2);
    expect(result.retired).toEqual([]);
    expect(result.created).toEqual([]);
    expect(h.agents.update).not.toHaveBeenCalled();
    expect(h.agents.createChild).not.toHaveBeenCalled();
    expect(h.prisma.predictionEvolution.create).not.toHaveBeenCalled();
  });

  it('aposenta o pior terço e cria filhos dos dois melhores na geração seguinte', async () => {
    const h = setup();
    const ranked = [
      summary({ id: 'a1', name: 'Alpha', kind: 'quant', score: 100 }),
      summary({ id: 'a2', name: 'Beta', kind: 'llm', score: 90, prompt: 'tese llm' }),
      summary({ id: 'a3', name: 'Gamma', score: 80 }),
      summary({ id: 'a4', name: 'Delta', score: 70 }),
      summary({ id: 'a5', name: 'Epsilon', score: 60 }),
      summary({ id: 'a6', name: 'Zeta', score: 50 }),
    ];
    h.agents.list.mockResolvedValue(ranked);
    h.agents.champion.mockResolvedValue(ranked[0]);
    h.agents.createChild.mockImplementation(
      (_tenantId: string, parentId: string, input: { name: string }) =>
        Promise.resolve(
          summary({
            id: `child-${parentId}`,
            name: input.name,
            generation: 2,
            parentId,
            score: -4,
            settled: 0,
          }),
        ),
    );

    const result = await h.service.run('tenant-1');

    expect(h.agents.update).toHaveBeenCalledTimes(2);
    expect(h.agents.update).toHaveBeenNthCalledWith(1, 'tenant-1', 'a5', { status: 'RETIRED' });
    expect(h.agents.update).toHaveBeenNthCalledWith(2, 'tenant-1', 'a6', { status: 'RETIRED' });

    expect(h.agents.createChild).toHaveBeenCalledTimes(2);
    const [firstTenant, firstParent, firstInput] = h.agents.createChild.mock.calls[0];
    expect(firstTenant).toBe('tenant-1');
    expect(firstParent).toBe('a1');
    expect(firstInput.name).toBe('Alpha v2');
    // A mutação é pequena, mas passa pelos limites do normalizeConfig.
    expect(firstInput.config.maxShares).toBeGreaterThanOrEqual(10);
    expect(firstInput.config.maxShares).toBeLessThanOrEqual(500);
    expect(firstInput.config.riskPct).toBeGreaterThanOrEqual(0.25);
    expect(firstInput.config.riskPct).toBeLessThanOrEqual(10);
    expect(firstInput.config.minPrice).toBeGreaterThanOrEqual(0.01);
    expect(firstInput.config.maxPrice).toBeLessThanOrEqual(0.99);

    const [, secondParent, secondInput] = h.agents.createChild.mock.calls[1];
    expect(secondParent).toBe('a2');
    expect(secondInput.prompt).toContain('Aprendizado da geração 1');

    expect(result).toMatchObject({
      generation: 2,
      retired: ['Epsilon', 'Zeta'],
      created: ['Alpha v2', 'Beta v2'],
      champion: 'Alpha',
    });

    const record = h.prisma.predictionEvolution.create.mock.calls[0][0].data;
    expect(record).toMatchObject({ tenantId: 'tenant-1', generation: 2, kind: 'manual' });
    expect(record.summary).toMatchObject({
      generation: 2,
      retired: ['Epsilon', 'Zeta'],
      created: ['Alpha v2', 'Beta v2'],
      champion: 'Alpha',
    });
    expect(record.summary.ranked).toHaveLength(6);
    expect(record.summary.ranked[0]).toEqual({
      name: 'Alpha',
      score: 100,
      roiPct: 10,
      brier: 0.22,
      settled: 30,
    });
  });

  it('congela a população quando o campeão está pronto para avaliação real', async () => {
    const h = setup();
    const champion = summary({
      id: 'a1',
      name: 'Alpha',
      score: 120,
      readiness: { ready: true, checks: [] },
    });
    h.agents.list.mockResolvedValue([
      champion,
      summary({ id: 'a2', score: 90 }),
      summary({ id: 'a3', score: 80 }),
    ]);
    h.agents.champion.mockResolvedValue(champion);

    const result = await h.service.run('tenant-1', 'auto');

    expect(result.skipped).toBe('campeão pronto para avaliação real');
    expect(result.retired).toEqual([]);
    expect(result.created).toEqual([]);
    expect(result.champion).toBe('Alpha');
    expect(h.agents.update).not.toHaveBeenCalled();
    expect(h.agents.createChild).not.toHaveBeenCalled();

    expect(h.prisma.predictionEvolution.create).toHaveBeenCalledTimes(1);
    const data = h.prisma.predictionEvolution.create.mock.calls[0][0].data;
    expect(data.summary.skipped).toBe('campeão pronto para avaliação real');
    expect(data.summary.champion).toBe('Alpha');
  });

  it('respeita o teto de 10 ativos aposentando os piores fora dos recém-criados', async () => {
    const h = setup();
    const ranked = Array.from({ length: 12 }, (_, index) =>
      summary({
        id: `a${index + 1}`,
        name: `Agente ${index + 1}`,
        score: 100 - index * 5,
      }),
    );
    h.agents.list.mockResolvedValue(ranked);
    h.agents.champion.mockResolvedValue(ranked[0]);
    h.agents.createChild.mockImplementation(
      (_tenantId: string, parentId: string, input: { name: string }) =>
        Promise.resolve(
          summary({
            id: `child-${parentId}`,
            name: input.name,
            generation: 2,
            parentId,
            score: -4,
            settled: 0,
          }),
        ),
    );

    const result = await h.service.run('tenant-1');

    // 2 piores do terço + 2 excedentes (a10 e a9), nunca os filhos.
    expect(h.agents.update).toHaveBeenCalledTimes(4);
    const retiredIds = h.agents.update.mock.calls.map((call) => call[1]);
    expect(retiredIds).toEqual(expect.arrayContaining(['a9', 'a10', 'a11', 'a12']));
    expect(retiredIds).not.toEqual(expect.arrayContaining(['a1', 'a2', 'child-a1', 'child-a2']));
    expect(result.retired).toHaveLength(4);
  });

  it('autoEvolve roda no máximo uma vez por hora por tenant', async () => {
    const h = setup();
    h.prisma.predictionAgent.groupBy.mockResolvedValue([{ tenantId: 'tenant-1' }]);
    h.prisma.predictionEvolution.findFirst.mockResolvedValue({ createdAt: new Date() });
    const run = jest.spyOn(h.service, 'run').mockResolvedValue({
      generation: 2,
      retired: [],
      created: [],
      champion: null,
    });

    await h.service.autoEvolve();
    expect(run).not.toHaveBeenCalled();

    h.prisma.predictionEvolution.findFirst.mockResolvedValue(null);
    const previousAuto = process.env.AGENT_EVOLUTION_AUTO;
    const previousCron = process.env.ENABLE_CRON;
    process.env.AGENT_EVOLUTION_AUTO = 'true';
    process.env.ENABLE_CRON = 'true';
    try {
      await h.service.autoEvolve();
    } finally {
      if (previousAuto === undefined) delete process.env.AGENT_EVOLUTION_AUTO;
      else process.env.AGENT_EVOLUTION_AUTO = previousAuto;
      if (previousCron === undefined) delete process.env.ENABLE_CRON;
      else process.env.ENABLE_CRON = previousCron;
    }
    expect(run).toHaveBeenCalledWith('tenant-1', 'auto');
  });
});
