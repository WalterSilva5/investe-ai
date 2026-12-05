import { PortfoliosService } from './portfolios.service';

function mockPrisma() {
  return {
    portfolio: {
      findFirst: jest.fn().mockResolvedValue({ id: 'p1', name: 'Principal', currency: 'BRL' }),
    },
    position: {
      findMany: jest.fn().mockResolvedValue([
        {
          id: 'pos-br',
          assetId: 'a1',
          quantity: 10,
          averagePrice: 20,
          invested: 200,
          asset: { symbol: 'PETR4', name: 'Petrobras', type: 'STOCK', currency: 'BRL' },
        },
        {
          id: 'pos-us',
          assetId: 'a2',
          quantity: 5,
          averagePrice: 100,
          invested: 2500,
          asset: { symbol: 'AAPL', name: 'Apple', type: 'STOCK', currency: 'USD' },
        },
      ]),
    },
    price: {
      findFirst: jest.fn().mockImplementation(async ({ where }: { where: { assetId: string } }) => {
        if (where.assetId === 'a1') return { close: 22 };
        if (where.assetId === 'a2') return { close: 110 };
        return null;
      }),
    },
  } as never;
}

function mockCurrency() {
  return {
    rateToBrl: jest.fn().mockImplementation(async (code: string) => ({
      rate: code === 'USD' ? 5 : 1,
      source: 'test',
    })),
  } as never;
}

describe('PortfoliosService (multi-moeda)', () => {
  it('mantém BRL sem conversão e converte USD para BRL', async () => {
    const service = new PortfoliosService(mockPrisma(), mockCurrency());
    const positions = await service.positions('t1', 'p1');

    const br = positions.find((p) => p.symbol === 'PETR4')!;
    expect(br.currency).toBe('BRL');
    expect(br.currentValue).toBeCloseTo(220);
    expect(br.fxRate).toBe(1);

    const us = positions.find((p) => p.symbol === 'AAPL')!;
    expect(us.currency).toBe('USD');
    expect(us.originalValue).toBeCloseTo(550); // 5 × 110 USD
    expect(us.fxRate).toBe(5);
    expect(us.currentValue).toBeCloseTo(2750); // em BRL
  });

  it('summary totaliza em BRL e sinaliza moeda estrangeira', async () => {
    const service = new PortfoliosService(mockPrisma(), mockCurrency());
    const summary = await service.summary('t1', 'p1');
    expect(summary.displayCurrency).toBe('BRL');
    expect(summary.hasForeignCurrency).toBe(true);
    expect(summary.foreignSymbols).toEqual(['AAPL']);
    expect(summary.totalValue).toBeCloseTo(220 + 2750);
  });
});
