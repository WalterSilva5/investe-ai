import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { Prisma, PredictionTrade, PredictionTuneEvent } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  BRIER_BASELINE,
  CalibrationBucket,
  TuneChange,
  TuningMetrics,
  brierScore,
  calibrationBuckets,
  modeledEdge,
  realizedEdge,
  tuneConfig,
} from './calibration';
import { DEFAULT_STRATEGY_CONFIG, StrategyConfig } from './strategy';

/** Janela de trades considerada em cada medição (mais recentes primeiro). */
const SAMPLE_SIZE = 200;

/** Amostra mínima de pares liquidados para o auto-ajuste agir. */
const MIN_CALIBRATION_SAMPLES = 20;

/** Settlements novos necessários para a rodada automática valer a pena. */
const AUTO_MIN_NEW_SETTLES = 5;

/** Intervalo mínimo entre duas rodadas automáticas do mesmo tenant. */
const AUTO_MIN_INTERVAL_MS = 60 * 60 * 1000;

/** Teto de entradas carregadas para reconstruir o fairP dos settlements. */
const ENTRY_LOOKBACK = 1000;

/** Origem da rodada de tuning, gravada no evento de auditoria. */
export type TuneKind = 'auto' | 'manual';

/** Métricas como ficam persistidas (nomes do contrato da trilha). */
export interface TuneMetricsSnapshot {
  n: number;
  brier: number | null;
  gap: number | null;
  edgeRealizado: number | null;
  edgeModelado: number | null;
  winRate: number | null;
  buckets: CalibrationBucket[];
  measuredAt: string;
}

export interface TuneOutcome {
  config: StrategyConfig;
  changes: TuneChange[];
  metrics: TuneMetricsSnapshot;
  /** Motivo quando nada mudou (ex.: amostra insuficiente). */
  reason: string | null;
}

export interface CalibrationReport {
  n: number;
  brier: number | null;
  brierBaseline: number;
  gap: number | null;
  realizedEdgePerContract: number | null;
  modeledEdgePerContract: number | null;
  winRate: number | null;
  buckets: CalibrationBucket[];
  configAtual: StrategyConfig;
  lastTune: TuneEventView | null;
}

export interface TuneEventView {
  id: string;
  kind: string;
  changes: unknown;
  metrics: unknown;
  createdAt: Date;
}

export interface ModelStateView {
  config: StrategyConfig;
  calibration: unknown;
  updatedAt: Date | null;
  events: TuneEventView[];
}

export interface AutoTuneSkip {
  tenantId: string;
  skipped: string;
}

interface Measurement {
  /** Métricas cruas para as regras de tuning. */
  metrics: TuningMetrics;
  /** Retrato arredondado, persistido no estado e no evento. */
  snapshot: TuneMetricsSnapshot;
}

const round4 = (value: number | null): number | null =>
  value === null || !Number.isFinite(value) ? null : Math.round(value * 10_000) / 10_000;

/** Converte para JSON do Prisma sem depender da forma da interface de origem. */
function toJson(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

/** Chave do mercado + lado liquidado, usada para casar SETTLE com a entrada. */
function marketKey(row: Pick<PredictionTrade, 'marketSlug' | 'outcome'>): string {
  return `${row.marketSlug}|${row.outcome}`;
}

/**
 * Calibração e auto-ajuste dos parâmetros da mesa de previsões.
 *
 * Mede o que o modelo dizia na entrada (fairPAtEntry) contra o que o mercado
 * resolveu (resolvedUp) e o PnL dos settlements, aplica `tuneConfig` com
 * passos limitados e persiste a config em `PredictionModelState` com trilha
 * de auditoria em `PredictionTuneEvent`.
 *
 * O desk lê a config persistida a cada ciclo e cai nos defaults quando o
 * tenant nunca passou por tuning.
 */
@Injectable()
export class TuningService {
  private readonly logger = new Logger(TuningService.name);

  constructor(private readonly prisma: PrismaService) {}

  // ---------------------------------------------------------------------------
  // Leitura e medição
  // ---------------------------------------------------------------------------

  /** Trades BUY/SETTLE mais recentes do tenant (janela limitada). */
  private loadTrades(tenantId: string): Promise<PredictionTrade[]> {
    return this.prisma.predictionTrade.findMany({
      where: { tenantId, side: { in: ['BUY', 'SETTLE'] } },
      orderBy: { createdAt: 'desc' },
      take: SAMPLE_SIZE,
    });
  }

  /**
   * Entradas dos mercados liquidados na janela. O SETTLE do desk não copia o
   * fairPAtEntry da compra; aqui reconstruímos o fairP médio ponderado das
   * compras para o par de calibração. Se o SETTLE já trouxer o campo, ele
   * tem prioridade.
   */
  private loadEntries(tenantId: string, slugs: string[]): Promise<PredictionTrade[]> {
    if (!slugs.length) return Promise.resolve([]);
    return this.prisma.predictionTrade.findMany({
      where: { tenantId, side: 'BUY', marketSlug: { in: slugs } },
      orderBy: { createdAt: 'desc' },
      take: ENTRY_LOOKBACK,
    });
  }

  /**
   * Monta os pares e as métricas a partir dos trades.
   *
   * pUp é a probabilidade de UP: fairPAtEntry é a probabilidade do lado
   * comprado, então compra DOWN entra como 1 - fairPAtEntry. O resultado do
   * par é resolvedUp (UP venceu?). Brier e gap ficam na mesma régua.
   */
  private measure(trades: PredictionTrade[], entries: PredictionTrade[]): Measurement {
    const entryFair = new Map<string, { weighted: number; shares: number }>();
    for (const row of entries) {
      const fair = row.fairPAtEntry;
      if (fair === null || !Number.isFinite(fair)) continue;
      const shares = Math.max(0, Number(row.shares) || 0);
      const bucket = entryFair.get(marketKey(row)) ?? { weighted: 0, shares: 0 };
      bucket.weighted += shares * fair;
      bucket.shares += shares;
      entryFair.set(marketKey(row), bucket);
    }

    // Um settlement por mercado/lado: o primeiro da lista (mais recente) vale.
    const seen = new Set<string>();
    const settles: PredictionTrade[] = [];
    for (const row of trades) {
      if (row.side !== 'SETTLE' || typeof row.resolvedUp !== 'boolean') continue;
      const key = marketKey(row);
      if (seen.has(key)) continue;
      seen.add(key);
      settles.push(row);
    }

    const pairs: Array<{ pUp: number; upWon: boolean }> = [];
    let wins = 0;
    for (const row of settles) {
      const resolvedUp = row.resolvedUp as boolean;
      const sideUp = row.outcome === 'UP';
      if (sideUp ? resolvedUp : !resolvedUp) wins += 1;

      const fallback = entryFair.get(marketKey(row));
      const entry =
        row.fairPAtEntry ??
        (fallback && fallback.shares > 0 ? fallback.weighted / fallback.shares : null);
      if (entry === null || !Number.isFinite(entry) || entry < 0 || entry > 1) continue;
      pairs.push({ pUp: sideUp ? entry : 1 - entry, upWon: resolvedUp });
    }

    const brier = brierScore(pairs);
    const meanP = pairs.length
      ? pairs.reduce((sum, pair) => sum + pair.pUp, 0) / pairs.length
      : null;
    const observedUp = pairs.length
      ? pairs.reduce((sum, pair) => sum + (pair.upWon ? 1 : 0), 0) / pairs.length
      : null;
    const gap = meanP !== null && observedUp !== null ? meanP - observedUp : null;

    // Edge realizado: só settlements com PnL conhecido.
    const realized = realizedEdge(
      trades
        .filter((row) => row.side === 'SETTLE')
        .map((row) => ({ shares: row.shares, pricePaid: row.price, pnlUsd: row.pnlUsd })),
    );
    // Edge modelado: entradas com fairP e preço efetivamente pagos.
    const modeled = modeledEdge(
      trades
        .filter((row) => row.side === 'BUY')
        .map((row) => ({
          shares: row.shares,
          fairPAtEntry: row.fairPAtEntry,
          pricePaid: row.pricePaid ?? row.price,
        })),
    );

    const buckets = calibrationBuckets(pairs);
    const winRate = settles.length ? wins / settles.length : null;

    return {
      metrics: {
        n: pairs.length,
        brier,
        gap,
        realizedEdge: realized,
        modeledEdge: modeled,
        winRate,
      },
      snapshot: {
        n: pairs.length,
        brier: round4(brier),
        gap: round4(gap),
        edgeRealizado: round4(realized),
        edgeModelado: round4(modeled),
        winRate: round4(winRate),
        buckets: buckets.map((bucket) => ({
          ...bucket,
          avgP: round4(bucket.avgP),
          winRate: round4(bucket.winRate),
        })),
        measuredAt: new Date().toISOString(),
      },
    };
  }

  // ---------------------------------------------------------------------------
  // Config efetiva
  // ---------------------------------------------------------------------------

  /**
   * Config do tenant: defaults do desk sobrescritos apenas por números
   * válidos, com as mesmas faixas de sanidade usadas na leitura do desk.
   */
  private resolveConfig(raw: unknown): StrategyConfig {
    const config: StrategyConfig = { ...DEFAULT_STRATEGY_CONFIG };
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return config;

    const source = raw as Record<string, unknown>;
    const numeric = (
      key: keyof StrategyConfig,
      min: number,
      max: number,
      integer = false,
    ): void => {
      const value = Number(source[key]);
      if (!Number.isFinite(value) || value < min || value > max) return;
      (config as unknown as Record<string, number>)[key] = integer
        ? Math.round(value)
        : value;
    };

    numeric('edgeThreshold', 0.001, 0.5);
    numeric('feeBuffer', 0, 0.2);
    numeric('maxShares', 1, 1_000_000, true);
    numeric('sizeStep', 1, 100_000, true);
    numeric('hedgeRatio', 0, 1);
    // Coerência mínima: teto nunca abaixo do lote (mesma regra do desk).
    config.maxShares = Math.max(config.maxShares, config.sizeStep);
    return config;
  }

  // ---------------------------------------------------------------------------
  // API pública (controller e cron)
  // ---------------------------------------------------------------------------

  /**
   * Retrato da calibração na janela recente, sem gravar nada.
   * `lastTune` é o evento mais recente (auto ou manual).
   */
  async calibration(tenantId: string): Promise<CalibrationReport> {
    const trades = await this.loadTrades(tenantId);
    const slugs = Array.from(
      new Set(
        trades
          .filter((row) => row.side === 'SETTLE')
          .map((row) => row.marketSlug),
      ),
    );
    const [entries, state, lastTune] = await Promise.all([
      this.loadEntries(tenantId, slugs),
      this.prisma.predictionModelState.findUnique({ where: { tenantId } }),
      this.prisma.predictionTuneEvent.findFirst({
        where: { tenantId },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    const { metrics, snapshot } = this.measure(trades, entries);

    return {
      n: snapshot.n,
      brier: snapshot.brier,
      brierBaseline: BRIER_BASELINE,
      gap: snapshot.gap,
      realizedEdgePerContract: snapshot.edgeRealizado,
      modeledEdgePerContract: snapshot.edgeModelado,
      winRate: snapshot.winRate,
      buckets: snapshot.buckets,
      configAtual: this.resolveConfig(state?.config),
      lastTune: this.eventView(lastTune),
    };
  }

  /**
   * Roda uma rodada de tuning: mede, aplica as regras (com amostra mínima e
   * passo limitado), faz upsert da config e grava o evento de auditoria.
   * Mesmo sem mudanças o evento é gravado — histórico de tentativas importa.
   */
  async tune(tenantId: string, kind: TuneKind = 'auto'): Promise<TuneOutcome> {
    const trades = await this.loadTrades(tenantId);
    const slugs = Array.from(
      new Set(
        trades
          .filter((row) => row.side === 'SETTLE')
          .map((row) => row.marketSlug),
      ),
    );
    const [entries, state] = await Promise.all([
      this.loadEntries(tenantId, slugs),
      this.prisma.predictionModelState.findUnique({ where: { tenantId } }),
    ]);

    const { metrics, snapshot } = this.measure(trades, entries);
    const current = this.resolveConfig(state?.config);
    const tuned = tuneConfig(current, metrics, {
      minSamples: MIN_CALIBRATION_SAMPLES,
    });

    await this.prisma.predictionModelState.upsert({
      where: { tenantId },
      create: {
        tenantId,
        config: toJson(tuned.config),
        calibration: toJson(snapshot),
      },
      update: {
        config: toJson(tuned.config),
        calibration: toJson(snapshot),
      },
    });
    await this.prisma.predictionTuneEvent.create({
      data: {
        tenantId,
        kind,
        changes: toJson(tuned.changes),
        metrics: toJson(snapshot),
      },
    });

    this.logger.log(
      `Tuning ${kind} tenant=${tenantId}: n=${snapshot.n} brier=${snapshot.brier} ` +
        `edge=${snapshot.edgeRealizado} · ${tuned.changes.length} mudança(s)` +
        (tuned.reason ? ` · ${tuned.reason}` : ''),
    );

    return {
      config: tuned.config,
      changes: tuned.changes,
      metrics: snapshot,
      reason: tuned.reason,
    };
  }

  /** Config vigente + últimos eventos de tuning (para a tela de auditoria). */
  async model(tenantId: string): Promise<ModelStateView> {
    const [state, events] = await Promise.all([
      this.prisma.predictionModelState.findUnique({ where: { tenantId } }),
      this.prisma.predictionTuneEvent.findMany({
        where: { tenantId },
        orderBy: { createdAt: 'desc' },
        take: 10,
      }),
    ]);

    return {
      config: this.resolveConfig(state?.config),
      calibration: state?.calibration ?? null,
      updatedAt: state?.updatedAt ?? null,
      events: events.map((event) => this.eventView(event)).filter(Boolean) as TuneEventView[],
    };
  }

  /**
   * Rodada automática com dois freios: pelo menos 5 settlements novos desde
   * o último evento auto e no máximo uma rodada por hora por tenant.
   */
  async maybeAutoTune(tenantId: string): Promise<TuneOutcome | AutoTuneSkip> {
    const lastAuto = await this.prisma.predictionTuneEvent.findFirst({
      where: { tenantId, kind: 'auto' },
      orderBy: { createdAt: 'desc' },
    });

    const elapsed = lastAuto ? Date.now() - lastAuto.createdAt.getTime() : null;
    if (elapsed !== null && elapsed < AUTO_MIN_INTERVAL_MS) {
      return {
        tenantId,
        skipped: `rodada automática recente (${Math.round(elapsed / 60000)} min atrás)`,
      };
    }

    const newSettles = await this.prisma.predictionTrade.count({
      where: {
        tenantId,
        side: 'SETTLE',
        createdAt: { gt: lastAuto?.createdAt ?? new Date(0) },
      },
    });
    if (newSettles < AUTO_MIN_NEW_SETTLES) {
      return {
        tenantId,
        skipped: `poucos settlements novos (${newSettles}/${AUTO_MIN_NEW_SETTLES})`,
      };
    }

    return this.tune(tenantId, 'auto');
  }

  /**
   * Varredura periódica dos tenants com trades da mesa. Fica dentro do
   * próprio serviço para funcionar assim que o módulo registrar o provider,
   * sem cron extra no módulo. `ENABLE_CRON=false` desliga.
   */
  @Cron('*/10 * * * *')
  async autoTuneSweep(): Promise<void> {
    if (process.env.ENABLE_CRON === 'false') return;
    if (process.env.PREDICTION_TOURNAMENT === 'true') return;

    let tenants: string[] = [];
    try {
      const rows = await this.prisma.predictionTrade.findMany({
        distinct: ['tenantId'],
        select: { tenantId: true },
      });
      tenants = rows.map((row) => row.tenantId);
    } catch (error) {
      this.logger.warn(
        `Varredura de tuning sem acesso aos trades: ${(error as Error)?.message ?? error}`,
      );
      return;
    }

    for (const tenantId of tenants) {
      try {
        const result = await this.maybeAutoTune(tenantId);
        if ('skipped' in result) {
          this.logger.debug(`Tuning auto tenant=${tenantId} pulado: ${result.skipped}`);
        }
      } catch (error) {
        this.logger.warn(
          `Tuning auto falhou para tenant=${tenantId}: ${(error as Error)?.message ?? error}`,
        );
      }
    }
  }

  /** Remove campos internos e entrega o evento como veio do banco. */
  private eventView(event: PredictionTuneEvent | null): TuneEventView | null {
    if (!event) return null;
    return {
      id: event.id,
      kind: event.kind,
      changes: event.changes,
      metrics: event.metrics,
      createdAt: event.createdAt,
    };
  }
}
