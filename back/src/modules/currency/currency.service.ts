import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

/**
 * Conversão de moedas para BRL.
 *
 * Sem dependência de outros módulos (evita ciclo com MarketModule, que já
 * importa PortfoliosModule): busca o câmbio USD/BRL e EUR/BRL na mesma fonte
 * pública do FxService (AwesomeAPI), persiste a última cotação do dia na
 * tabela FxRate e usa essa tabela como fallback quando a fonte falha.
 *
 * Moedas suportadas: BRL, USD, EUR. Qualquer outra sigla é tratada como
 * taxa 1 (sem conversão) para nunca quebrar dados legados.
 */

const FX_URL = 'https://economia.awesomeapi.com.br/json/last/USD-BRL,EUR-BRL';
const CACHE_TTL_MS = 30 * 60 * 1000;

export const SUPPORTED_CURRENCIES = ['BRL', 'USD', 'EUR'] as const;
export type SupportedCurrency = (typeof SUPPORTED_CURRENCIES)[number];

export function normalizeCurrency(input: unknown): string {
  const code = String(input || 'BRL').trim().toUpperCase();
  return SUPPORTED_CURRENCIES.includes(code as SupportedCurrency) ? code : 'BRL';
}

@Injectable()
export class CurrencyService {
  private readonly logger = new Logger(CurrencyService.name);
  private cache: { rates: Record<string, number>; at: number } | null = null;

  constructor(private readonly prisma: PrismaService) {}

  /** Taxas USD→BRL e EUR→BRL (unidades de BRL por 1 unidade estrangeira). */
  async getRates(): Promise<Record<string, number>> {
    if (this.cache && Date.now() - this.cache.at < CACHE_TTL_MS) {
      return this.cache.rates;
    }
    try {
      const response = await fetch(FX_URL, { signal: AbortSignal.timeout(8000) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const raw = (await response.json()) as Record<string, Record<string, string>>;
      const rates: Record<string, number> = {};
      for (const item of Object.values(raw)) {
        const bid = Number(item.bid);
        if (item.code && Number.isFinite(bid) && bid > 0) {
          rates[item.code.toUpperCase()] = bid;
        }
      }
      if (!rates.USD) throw new Error('USD ausente na resposta');
      await this.persistRates(rates).catch(() => undefined);
      this.cache = { rates, at: Date.now() };
      return rates;
    } catch (error) {
      this.logger.warn(`Câmbio indisponível, usando última cotação salva: ${(error as Error).message}`);
      const fallback = await this.lastSavedRates().catch(() => ({}));
      this.cache = { rates: fallback, at: Date.now() };
      return fallback;
    }
  }

  /** Taxa de conversão: quantos BRL vale 1 unidade da moeda. BRL = 1. */
  async rateToBrl(currency: unknown): Promise<{ rate: number; source: string }> {
    const code = String(currency || 'BRL').trim().toUpperCase();
    if (code === 'BRL' || !code) return { rate: 1, source: 'BRL' };
    const rates = await this.getRates();
    const rate = rates[code];
    if (rate && Number.isFinite(rate) && rate > 0) {
      return { rate, source: 'fx-live-or-saved' };
    }
    return { rate: 1, source: 'fallback-1:1' };
  }

  /** Converte um valor da moeda de origem para BRL. */
  async toBrl(amount: number, currency: unknown): Promise<{ value: number; rate: number; source: string }> {
    const { rate, source } = await this.rateToBrl(currency);
    return { value: amount * rate, rate, source };
  }

  private async persistRates(rates: Record<string, number>): Promise<void> {
    const day = new Date();
    day.setUTCHours(0, 0, 0, 0);
    for (const [code, rate] of Object.entries(rates)) {
      await this.prisma.fxRate.upsert({
        where: { pair_date: { pair: `${code}/BRL`, date: day } },
        create: { pair: `${code}/BRL`, date: day, rate, source: 'AwesomeAPI', fetchedAt: new Date() },
        update: { rate, source: 'AwesomeAPI', fetchedAt: new Date() },
      });
    }
  }

  private async lastSavedRates(): Promise<Record<string, number>> {
    const rows = await this.prisma.fxRate.findMany({
      where: { pair: { in: ['USD/BRL', 'EUR/BRL'] } },
      orderBy: { date: 'desc' },
      take: 10,
    });
    const rates: Record<string, number> = {};
    for (const row of rows) {
      const code = row.pair.split('/')[0];
      if (!(code in rates)) rates[code] = Number(row.rate);
    }
    return rates;
  }
}
