import { ProfileService } from './profile.service';

function mockPrisma(policy: unknown = null) {
  const store = { current: policy };
  return {
    investmentPolicy: {
      findUnique: jest.fn().mockImplementation(async () => store.current),
      upsert: jest.fn().mockImplementation(async ({ create, update }: { create: object; update: object }) => {
        store.current = { ...(store.current as object), ...create, ...update };
        return store.current;
      }),
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
  } as never;
}

describe('ProfileService', () => {
  it('retorna perfil vazio quando nunca cadastrado', async () => {
    const service = new ProfileService(mockPrisma(null));
    const view = await service.get('t1');
    expect(view.riskProfile).toBeNull();
    expect(view.onboarded).toBe(false);
    expect(view.targetAllocation).toEqual({});
  });

  it('salva perfil e higieniza o mapa de alocação', async () => {
    const service = new ProfileService(mockPrisma(null));
    const view = await service.upsert('t1', {
      riskProfile: 'MODERADO',
      horizon: 'LONGO',
      targetAllocation: { stock: 60, FII: 40, lixo: Number.NaN } as never,
      rebalanceBand: 5,
      goalName: 'Aposentadoria',
      goalAmount: 1000000,
      reserveTarget: 30000,
    });
    expect(view.riskProfile).toBe('MODERADO');
    expect(view.targetAllocation).toEqual({ STOCK: 60, FII: 40 });
    expect(view.rebalanceBand).toBe(5);
  });

  it('complete marca o onboarding', async () => {
    const service = new ProfileService(mockPrisma(null));
    const view = await service.complete('t1');
    expect(view.onboarded).toBe(true);
  });

  it('aiContext avisa quando não há perfil', async () => {
    const service = new ProfileService(mockPrisma(null));
    const ctx = await service.aiContext('t1');
    expect(ctx.hasProfile).toBe(false);
  });

  it('aiContext resume o IPS quando há perfil', async () => {
    const service = new ProfileService(
      mockPrisma({
        riskProfile: 'ARROJADO',
        horizon: 'LONGO',
        targetAllocation: { STOCK: 80 },
        bands: {},
        rebalanceBand: null,
        goalName: 'Casa',
        goalAmount: 500000,
        goalDate: new Date('2030-01-01'),
        reserveTarget: 20000,
        onboarded: true,
        onboardedAt: new Date(),
      }),
    );
    const ctx = await service.aiContext('t1');
    expect(ctx.hasProfile).toBe(true);
    expect(ctx.perfilDeRisco).toBe('ARROJADO');
  });
});
