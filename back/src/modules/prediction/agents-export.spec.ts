import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AgentsService } from './agents.service';
import { DEFAULT_AGENT_CONFIG, AGENT_INITIAL_BANKROLL } from './agent.config';

/**
 * Exportação lab → perfil (sem rede, sem quota): prisma e registry mockados.
 */
describe('AgentsService.exportAsProfile', () => {
  const tenantId = 'tenant-lab-test';
  const agentRow = {
    id: 'agent-1',
    tenantId,
    name: 'Edge Hunter',
    kind: 'quant',
    status: 'ACTIVE',
    prompt: 'Comprar barato quando o edge líquido passa do limiar, com faixa de preço e atraso de entrada para evitar ruído.',
    config: { ...DEFAULT_AGENT_CONFIG } as unknown as Prisma.JsonValue,
    generation: 3,
    parentId: null,
    initialBankroll: AGENT_INITIAL_BANKROLL,
    cash: 1100,
    equity: 1100,
    peakEquity: 1100,
    realizedPnl: 100,
    tradesCount: 10,
    settledCount: 10,
    wins: 7,
    losses: 3,
    brierSum: 2,
    brierCount: 10,
    lastRunAt: null,
    lastDecisionAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  function makeService() {
    const prisma = {
      predictionAgent: {
        findFirst: jest.fn(async ({ where }: never) => {
          const w = where as { id: string; tenantId: string };
          return w.tenantId === tenantId && w.id === 'agent-1' ? agentRow : null;
        }),
      },
      predictionAgentTrade: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const prompts = {
      upsertLabExport: jest.fn(async (profileId: string, systemPrompt: string, notes?: string) => ({
        id: 'prompt-1',
        profileId,
        version: 1,
        status: 'candidate',
        systemPrompt,
        notes,
      })),
    };
    const service = new AgentsService(prisma as unknown as PrismaService, prompts as never);
    return { service, prisma, prompts };
  }

  it('cria perfil lab-* com prompt + config + métricas, sem ativar', async () => {
    const { service, prompts } = makeService();
    const result = await service.exportAsProfile(tenantId, 'agent-1');

    expect(result.profileId.startsWith('lab-')).toBe(true);
    expect(result.status).toBe('candidate');
    expect(result.agentId).toBe('agent-1');
    expect(prompts.upsertLabExport).toHaveBeenCalledTimes(1);
    const [profileId, systemPrompt, notes] = prompts.upsertLabExport.mock.calls[0];
    expect(profileId).toContain('edge-hunter');
    expect(systemPrompt).toContain('Comprar barato');
    expect(systemPrompt).toContain('edgeThreshold');
    expect(notes).toContain('Edge Hunter');
  });

  it('reexportar gera o mesmo profileId (atualiza em vez de duplicar)', async () => {
    const { service } = makeService();
    const first = await service.exportAsProfile(tenantId, 'agent-1');
    const second = await service.exportAsProfile(tenantId, 'agent-1');
    expect(second.profileId).toBe(first.profileId);
  });

  it('aceita profileId explícito', async () => {
    const { service, prompts } = makeService();
    const result = await service.exportAsProfile(tenantId, 'agent-1', 'lab-meu-fundo');
    expect(result.profileId).toBe('lab-meu-fundo');
    expect(prompts.upsertLabExport.mock.calls[0][0]).toBe('lab-meu-fundo');
  });

  it('404 quando o agente não é do tenant', async () => {
    const { service } = makeService();
    await expect(service.exportAsProfile('outro-tenant', 'agent-1')).rejects.toThrow('Agente não encontrado');
  });
});
