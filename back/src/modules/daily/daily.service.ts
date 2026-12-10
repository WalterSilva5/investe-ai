import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { QuotesService } from '../market/quotes.service';
import { MacroService } from '../market/macro.service';
import { PortfoliosService } from '../portfolios/portfolios.service';
import { OpportunitiesService } from '../opportunities/opportunities.service';
import { FinanceService } from '../finance/finance.service';
import { DocumentsService } from '../documents/documents.service';
import { NotificationsService } from '../notifications/notifications.service';
import { correlationPairs, alignSeries, weeklySample, round2 } from '../ai/tool-math';
import { buildDailyPlan, PlanItem } from './daily-plan';

/**
 * ROTINA DIÁRIA de dinheiro: compõe, em uma tela, o dia do investidor —
 * panorama, oportunidades (com a régua do app), riscos da carteira
 * (concentração, estresse, correlação), caixa e um PLANO acionável.
 *
 * Composição determinística a partir dos módulos existentes; cache por dia
 * (pesquisas varrem o universo e custam chamadas de cotação). Nada aqui
 * recomenda compra/venda: aponta o que observar, com números e fontes.
 */

interface DeskCacheEntry {
  at: number;
  desk: Record<string, unknown>;
}

const DAY_TTL_MS = 12 * 3600 * 1000;

@Injectable()
export class DailyService {
  private readonly logger = new Logger(DailyService.name);
  private cache = new Map<string, DeskCacheEntry>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly quotes: QuotesService,
    private readonly macro: MacroService,
    private readonly portfolios: PortfoliosService,
    private readonly opportunities: OpportunitiesService,
    private readonly finance: FinanceService,
    private readonly documents: DocumentsService,
    private readonly notifications: NotificationsService,
  ) {}

  /** Desk do dia (cache ~12h por tenant). force=true recompõe. */
  async desk(tenantId: string, force = false): Promise<Record<string, unknown>> {
    const cached = this.cache.get(tenantId);
    if (!force && cached && Date.now() - cached.at < DAY_TTL_MS) {
      return { ...cached.desk, cachedAt: new Date(cached.at).toISOString(), cached: true };
    }
    const desk = await this.compose(tenantId);
    this.cache.set(tenantId, { at: Date.now(), desk });
    return { ...desk, cachedAt: new Date().toISOString(), cached: false };
  }

  /** Composição completa: panorama + oportunidades + riscos + caixa + plano. */
  private async compose(tenantId: string) {
    const generatedAt = new Date().toISOString();

    // ── Panorama (índices + cripto, variação do dia) ─────────────────────────
    const panorama = await Promise.all(
      ['BOVA11', 'IVVB11', 'BTC', 'ETH'].map(async (symbol) => {
        try {
          const indicators = (await this.quotes.indicators(symbol, '3mo')) as {
            symbol: string;
            currency: string;
            current: number;
            changed: { d1: number | null; m1: number | null };
          };
          return {
            symbol: indicators.symbol,
            currency: indicators.currency,
            price: indicators.current,
            day1Pct: indicators.changed.d1,
            month1Pct: indicators.changed.m1,
          };
        } catch {
          return { symbol, unavailable: true };
        }
      }),
    );

    // ── Oportunidades do dia (régua do app, sem LLM) ──────────────────────────
    const opportunities: Array<Record<string, unknown>> = [];
    try {
      const seers = (await this.quotes.seerScan('1y', 5)) as {
        items?: Array<{
          symbol: string;
          setupLabel: string;
          verdict: string;
          score: number;
          winRate: number | null;
        }>;
      };
      const topSeers = (seers.items || []).slice(0, 3);
      for (const item of topSeers) {
        // Ratio e winRate de 10 pregões vêm do outlook (o seer ranqueia pelo padrão).
        let ratio: number | null = null;
        let winRate10: number | null = null;
        try {
          const outlook = (await this.quotes.outlook(item.symbol, '1y')) as {
            read?: { ratio?: number | null };
            pattern?: { winRate10?: number | null };
          };
          ratio = outlook.read?.ratio ?? null;
          winRate10 = outlook.pattern?.winRate10 ?? null;
        } catch {
          // sem outlook agora: entra sem a relação (o plano exige ratio para destacar)
        }
        opportunities.push({
          source: 'Analista (padrão do papel)',
          symbol: item.symbol,
          setup: item.setupLabel,
          signal: item.verdict,
          score: item.score,
          winRate10,
          ratio,
        });
      }
    } catch (error) {
      this.logger.warn(`Analista no desk falhou: ${(error as Error).message.slice(0, 80)}`);
    }
    try {
      const contrarian = (await this.opportunities.contrarian(tenantId, 3)) as {
        items?: Array<Record<string, unknown>>;
      };
      for (const item of (contrarian.items || []).slice(0, 2)) {
        opportunities.push({
          source: 'Radar contrário (queda com sinal de virada)',
          symbol: item.symbol,
          setup: item.verdict,
          signal: item.verdict,
          score: item.score,
          winRate10: null,
          ratio: item.ratio ?? null,
        });
      }
    } catch (error) {
      this.logger.warn(`Radar contrário no desk falhou: ${(error as Error).message.slice(0, 80)}`);
    }

    // ── Riscos da carteira ────────────────────────────────────────────────────
    let risks: Record<string, unknown> | null = null;
    let positions: Array<{ symbol: string; currentValue: number }> = [];
    try {
      const portfolio = await this.portfolios.getDefaultPortfolio(tenantId);
      if (portfolio) {
        const raw = (await this.portfolios.positions(tenantId, portfolio.id)) as Array<{
          symbol: string;
          currentValue: number;
        }>;
        positions = raw.map((p) => ({ symbol: p.symbol, currentValue: p.currentValue }));
      }
    } catch {
      positions = [];
    }

    if (positions.length) {
      const total = positions.reduce((acc, p) => acc + p.currentValue, 0);
      const sorted = [...positions].sort((a, b) => b.currentValue - a.currentValue);
      const top = sorted[0];
      const topWeightPct = total > 0 ? round2((top.currentValue / total) * 100) : 0;
      const stressLossBrl = round2(total * 0.3);

      // Correlação entre as maiores posições (1 ano, retornos semanais).
      let correlatedPair: { a: string; b: string; r: number } | null = null;
      const symbolsForCorrelation = sorted.slice(0, 6).map((p) => p.symbol);
      if (symbolsForCorrelation.length >= 2) {
        try {
          const series: Array<{ symbol: string; points: Array<{ date: string; close: number }> }> = [];
          for (const symbol of symbolsForCorrelation) {
            try {
              const { points } = await this.quotes.history(symbol, '1y');
              series.push({ symbol, points });
            } catch {
              // símbolo sem histórico: fora da matriz
            }
          }
          if (series.length >= 2) {
            const aligned = weeklySample(alignSeries(series));
            const pairs = correlationPairs(
              series.map((s) => s.symbol),
              aligned,
            ).filter((p) => p.r != null) as Array<{ a: string; b: string; r: number }>;
            if (pairs.length) {
              correlatedPair = pairs.sort((a, b) => b.r - a.r)[0];
            }
          }
        } catch {
          correlatedPair = null;
        }
      }

      risks = {
        positionsCount: positions.length,
        totalValue: round2(total),
        topSymbol: top.symbol,
        topWeightPct,
        stressPct: 30,
        stressLossBrl,
        mostImpacted: sorted.slice(0, 3).map((p) => ({
          symbol: p.symbol,
          weightPct: total > 0 ? round2((p.currentValue / total) * 100) : 0,
          lossAt30Pct: round2(p.currentValue * 0.3),
        })),
        correlatedPair,
      };
    }

    // ── Caixa (finanças) ──────────────────────────────────────────────────────
    let cash = { investable: 0, monthlySurplus: 0, runwayMonths: null as number | null, hasPortfolio: positions.length > 0 };
    try {
      const summary = await this.finance.summary(tenantId);
      const personal = summary.books.find((b) => b.kind === 'pessoal');
      cash = {
        investable: summary.investable,
        monthlySurplus: summary.monthlySurplus,
        runwayMonths: personal?.runwayMonths ?? null,
        hasPortfolio: positions.length > 0,
      };
    } catch {
      // finanças não cadastradas: usa defaults neutros
    }

    // ── Macro (Selic/IPCA com ceticismo) ──────────────────────────────────────
    let macroInput = { selic: null as number | null, ipcaAnnual: null as number | null };
    try {
      const macro = (await this.macro.getMacro()) as {
        selic?: number;
        ipcaAnnual?: number;
      };
      macroInput = {
        selic: macro.selic != null ? Number(macro.selic) : null,
        ipcaAnnual: macro.ipcaAnnual != null ? Number(macro.ipcaAnnual) : null,
      };
    } catch {
      // BCB fora: plano segue sem item de macro
    }

    // ── Plano do dia ──────────────────────────────────────────────────────────
    const plan: PlanItem[] = buildDailyPlan({
      opportunities: opportunities.map((o) => ({
        symbol: String(o.symbol),
        signal: o.signal != null ? String(o.signal) : undefined,
        ratio: o.ratio != null ? Number(o.ratio) : null,
        winRate10: o.winRate10 != null ? Number(o.winRate10) : null,
        source: String(o.source),
      })),
      risks: risks
        ? {
            topSymbol: String(risks.topSymbol),
            topWeightPct: Number(risks.topWeightPct),
            stressLossBrl: Number(risks.stressLossBrl),
            stressLossPct: 30,
            correlatedPair: (risks.correlatedPair as { a: string; b: string; r: number } | null) ?? null,
          }
        : null,
      cash,
      macro: macroInput,
    });

    return {
      generatedAt,
      panorama,
      opportunities,
      risks,
      cash,
      macro: macroInput,
      plan,
      note:
        'Rotina diária educacional: compõe as réguas do app (Analista, Radar contrário, estresse, correlação, caixa) em um plano de observação e gestão. Não é recomendação de compra/venda.',
    };
  }

  /**
   * Cron (dias úteis 8h): compõe o desk, salva como documento do dia e
   * notifica com o resumo do plano.
   */
  async runDailyCron(): Promise<void> {
    const tenants = await this.prisma.tenant.findMany({
      where: { portfolios: { some: {} } },
      select: { id: true },
    });
    for (const tenant of tenants) {
      try {
        const desk = (await this.desk(tenant.id, true)) as {
          plan?: PlanItem[];
          generatedAt?: string;
        };
        const plan = desk.plan || [];
        const day = new Date().toLocaleDateString('pt-BR');
        const title = `Rotina diária — ${day}`;
        const body = [
          `# ${title}`,
          '',
          '## Plano do dia',
          ...plan.map(
            (item) =>
              `- [${item.priority.toUpperCase()}] ${item.title} — ${item.detail} (abrir: ${item.url})`,
          ),
          '',
          'Gerado automaticamente pela rotina diária do app. Conteúdo educacional — não é recomendação.',
        ].join('\n');
        await this.documents
          .create(tenant.id, { title, body, tags: 'rotina-diaria' })
          .catch(() => undefined);
        const headline = plan.find((i) => i.priority === 'alta') || plan[0];
        if (headline) {
          await this.notifications
            .notify(tenant.id, {
              kind: 'daily-desk',
              title: `📅 Rotina de hoje: ${headline.title}`,
              body: headline.detail.slice(0, 240),
              url: '/app/daily',
              dedupeKey: `daily-desk:${new Date().toISOString().slice(0, 10)}`,
            })
            .catch(() => undefined);
        }
        this.logger.log(`Rotina diária gerada para ${tenant.id} (${plan.length} itens).`);
      } catch (error) {
        this.logger.warn(
          `Rotina diária falhou para ${tenant.id}: ${(error as Error).message.slice(0, 100)}`,
        );
      }
    }
  }
}
