import { CurrencyService, normalizeCurrency } from './currency.service';

const FX = {
  USDBRL: { code: 'USD', codein: 'BRL', bid: '5.40' },
  EURBRL: { code: 'EUR', codein: 'BRL', bid: '6.00' },
};

function mockPrisma(rows: Array<{ pair: string; rate: number }> = []) {
  return {
    fxRate: {
      upsert: jest.fn().mockResolvedValue({}),
      findMany: jest.fn().mockResolvedValue(
        rows.map((r) => ({ pair: r.pair, rate: r.rate })),
      ),
    },
  } as never;
}

describe('CurrencyService', () => {
  const fetchMock = jest.fn();
  beforeAll(() => {
    global.fetch = fetchMock as unknown as typeof fetch;
  });
  beforeEach(() => fetchMock.mockReset());

  it('BRL converte com taxa 1 sem buscar a rede', async () => {
    const service = new CurrencyService(mockPrisma());
    const out = await service.toBrl(100, 'BRL');
    expect(out).toEqual({ value: 100, rate: 1, source: 'BRL' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('converte USD e EUR para BRL com a cotação ao vivo', async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => FX });
    const service = new CurrencyService(mockPrisma());

    const usd = await service.toBrl(10, 'USD');
    expect(usd.value).toBeCloseTo(54);
    expect(usd.rate).toBeCloseTo(5.4);

    // Segunda chamada usa o cache (1 fetch no total).
    const eur = await service.toBrl(10, 'EUR');
    expect(eur.value).toBeCloseTo(60);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('usa a última cotação salva (FxRate) quando a fonte falha', async () => {
    fetchMock.mockRejectedValue(new Error('network'));
    const service = new CurrencyService(
      mockPrisma([{ pair: 'USD/BRL', rate: 5.5 }]),
    );
    const out = await service.toBrl(2, 'USD');
    expect(out.value).toBeCloseTo(11);
  });

  it('moeda desconhecida cai para 1:1 sem quebrar', async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => FX });
    const service = new CurrencyService(mockPrisma());
    const out = await service.toBrl(7, 'JPY');
    expect(out.value).toBe(7);
    expect(out.source).toBe('fallback-1:1');
  });

  it('normalizeCurrency higieniza siglas', () => {
    expect(normalizeCurrency('usd')).toBe('USD');
    expect(normalizeCurrency('eur')).toBe('EUR');
    expect(normalizeCurrency(undefined)).toBe('BRL');
    expect(normalizeCurrency('xyz')).toBe('BRL');
  });
});
