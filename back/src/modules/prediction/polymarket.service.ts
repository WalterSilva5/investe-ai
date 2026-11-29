import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { bestAsk, bestBid, OrderBook, parseBook } from './book';
import {
  annualizedVolPct,
  clampProbability,
  edgeOf,
  round4,
  ValuationModel,
  valueUp,
} from './fair';

/**
 * Integração com a API pública da Polymarket + precificação dos mercados
 * "Up or Down" de cripto (BTC/ETH/SOL/XRP, janelas de 5 e 15 minutos).
 *
 * Dados:
 *  - Eventos/mercados: Gamma API (`/events?series_slug=...`), uma série por
 *    ativo+janela (btc-up-or-down-5m etc.).
 *  - Livro: CLOB (`/book?token_id=...`). Mercado sem livro devolve
 *    `{"error":"No orderbook exists..."}` → tratado como `empty`.
 *  - Candles de 1 minuto: Binance pública (`/klines`, sem chave) para o HAR.
 *    Fallback: CoinGecko `market_chart` (5 min), com RV₁ = RV₅.
 *  - Spot USD: último close do Binance; CoinGecko `simple/price` só como
 *    reserva quando não há candles.
 *
 * Concorrência: cache curto em memória (15 s) com deduplicação de requisições
 * em voo — o desk pode consultar a cada segundo sem multiplicar chamadas às
 * APIs públicas.
 */

export type PredictionAsset = 'BTC' | 'ETH' | 'SOL' | 'XRP';
export type PredictionWindow = '5m' | '15m';
export type BookStatus = 'live' | 'empty' | 'indicative';

export interface MarketSide {
  tokenId: string;
  /** Preço executável do outcome (melhor ask; bid como reserva). */
  price: number | null;
  fairP: number;
  /** fairP − price, sem buffer de taxas. */
  edge: number;
  /** (ln(K/S) − μ_τ) / s_τ — negativo quando o spot está acima do strike. */
  zScore: number;
}

/** Contrato consumido pelo desk/front. */
export interface MarketRow {
  id: string;
  slug: string;
  eventTitle: string;
  asset: PredictionAsset;
  window: PredictionWindow;
  endDate: string;
  secondsLeft: number;
  up: MarketSide;
  down: MarketSide;
  bookStatus: BookStatus;
  volume: number | null;
  liquidity: number | null;
  /** Modelo usado no fair value: HAR+Student-t ou Φ-normal de fallback. */
  model: ValuationModel;
  /** Extras de transparência do modelo. */
  strike?: number | null;
  strikeSource?: 'window' | 'spot' | null;
  spot?: number | null;
  volAnnualPct?: number | null;
  windowStart?: string;
}

export interface MarketDetail extends MarketRow {
  /** Livro cru dos dois outcomes (null quando a janela não abriu). */
  books: { up: OrderBook | null; down: OrderBook | null };
}

interface GammaMarket {
  id?: string;
  slug?: string;
  question?: string;
  endDate?: string;
  startDate?: string;
  startTime?: string;
  eventStartTime?: string;
  outcomes?: string | string[] | null;
  outcomePrices?: string | string[] | null;
  clobTokenIds?: string | string[] | null;
  bestBid?: number | string | null;
  bestAsk?: number | string | null;
  lastTradePrice?: number | string | null;
  volume?: number | string | null;
  liquidity?: number | string | null;
  cryptoMarketConfig?: { asset?: string; duration?: string } | null;
}

interface GammaEvent {
  id?: string;
  slug?: string;
  title?: string;
  question?: string;
  startTime?: string;
  endDate?: string;
  volume?: number | string | null;
  liquidity?: number | string | null;
  markets?: GammaMarket[];
}

interface PriceBar {
  /** Início da barra (epoch ms). */
  ts: number;
  open: number | null;
  close: number;
}

interface BarSeries {
  source: 'binance' | 'coingecko' | 'none';
  bars: PriceBar[];
  returns: number[];
  barMinutes: number;
  annualVolPct: number | null;
  /** Preço corrente (close da vela em formação / último ponto do fallback). */
  lastPrice: number | null;
}

interface ParsedMarket {
  slug: string;
  asset: PredictionAsset;
  window: PredictionWindow;
  endMs: number;
  startMs: number;
  upToken: string;
  downToken: string;
  upIndex: number;
  downIndex: number;
  event: GammaEvent;
  market: GammaMarket;
}

interface RowContext {
  now: number;
  series: Record<PredictionAsset, BarSeries>;
  spot: Partial<Record<PredictionAsset, number>>;
}

const GAMMA_API = 'https://gamma-api.polymarket.com';
const CLOB_API = 'https://clob.polymarket.com';
const COINGECKO_API = 'https://api.coingecko.com/api/v3';
const BINANCE_API = 'https://api.binance.com/api/v3';

const PREDICTION_ASSETS: PredictionAsset[] = ['BTC', 'ETH', 'SOL', 'XRP'];
const PREDICTION_WINDOWS: PredictionWindow[] = ['5m', '15m'];

const ASSETS: Record<
  PredictionAsset,
  { binance: string; coingecko: string; series: Record<PredictionWindow, string> }
> = {
  BTC: {
    binance: 'BTCUSDT',
    coingecko: 'bitcoin',
    series: { '5m': 'btc-up-or-down-5m', '15m': 'btc-up-or-down-15m' },
  },
  ETH: {
    binance: 'ETHUSDT',
    coingecko: 'ethereum',
    series: { '5m': 'eth-up-or-down-5m', '15m': 'eth-up-or-down-15m' },
  },
  SOL: {
    binance: 'SOLUSDT',
    coingecko: 'solana',
    series: { '5m': 'sol-up-or-down-5m', '15m': 'sol-up-or-down-15m' },
  },
  XRP: {
    binance: 'XRPUSDT',
    coingecko: 'ripple',
    series: { '5m': 'xrp-up-or-down-5m', '15m': 'xrp-up-or-down-15m' },
  },
};

const WINDOW_SECONDS: Record<PredictionWindow, number> = { '5m': 300, '15m': 900 };
const WINDOW_LABELS: Record<PredictionWindow, string> = { '5m': '5 minutos', '15m': '15 minutos' };

/** Cache curto: os endpoints públicos não precisam ser batidos a cada request. */
const CACHE_TTL_MS = 15_000;
/** Janela de mercados exibida pela mesa (mercados que terminam em até 15 min). */
const HORIZON_MS = 15 * 60 * 1000;
/** Eventos por série (5m ⇒ até 20 min; 15m ⇒ até 60 min à frente). */
const SERIES_EVENT_LIMIT = 4;
/** Tolerância para achar a barra que cobre o início da janela. */
const STRIKE_TOLERANCE_MS = 6 * 60 * 1000;
const DEFAULT_VOL_PCT = 60;
const MIN_VOL_PCT = 5;
const MAX_VOL_PCT = 300;
const ROW_CONCURRENCY = 8;
const FETCH_TIMEOUT_MS = 8_000;
const BOOK_TIMEOUT_MS = 6_000;

@Injectable()
export class PolymarketService {
  private readonly logger = new Logger(PolymarketService.name);
  private readonly cache = new Map<string, CacheEntry>();
  /** Strike do início da janela, memorizado por slug (a referência não muda). */
  private readonly strikes = new Map<string, { price: number; source: 'window' | 'spot'; at: number }>();

  /**
   * Mercados Up/Down abertos, ordenados pelo encerramento mais próximo.
   * `asset` e `window` são filtros opcionais (case-insensitive).
   */
  async upDownMarkets(rawAsset?: string, rawWindow?: string): Promise<MarketRow[]> {
    const asset = this.normalizeAssetFilter(rawAsset);
    const window = this.normalizeWindowFilter(rawWindow);
    const rows = await this.allRows();
    return rows.filter(
      (row) => (!asset || row.asset === asset) && (!window || row.window === window),
    );
  }

  /**
   * Livro cru de um token (asks crescentes, bids decrescentes, números).
   * `null` quando a CLOB não tem livro para o token.
   */
  async book(tokenId: string): Promise<OrderBook | null> {
    const id = String(tokenId || '').trim();
    if (!id) return null;
    return this.cached(`book:${id}`, CACHE_TTL_MS, async () => {
      try {
        const payload = await this.fetchJson<unknown>(
          `${CLOB_API}/book?token_id=${encodeURIComponent(id)}`,
          BOOK_TIMEOUT_MS,
        );
        return parseBook(payload);
      } catch (error) {
        this.logger.debug(
          `Livro indisponível (${id.slice(0, 12)}…): ${error instanceof Error ? error.message : 'erro'}`,
        );
        return null;
      }
    });
  }

  /** Um mercado pelo slug, com o livro cru dos dois outcomes. */
  async marketDetail(rawSlug: string): Promise<MarketDetail> {
    const slug = String(rawSlug || '')
      .trim()
      .toLowerCase();
    if (!slug) throw new BadRequestException('Informe o slug do mercado.');

    const market = await this.marketBySlug(slug);
    if (!market) throw new NotFoundException(`Mercado não encontrado: ${slug}`);

    const event: GammaEvent = {
      slug: market.slug || slug,
      title: market.question,
      startTime: market.startTime || market.eventStartTime,
      endDate: market.endDate,
      volume: market.volume,
      liquidity: market.liquidity,
      markets: [market],
    };
    const parsed = this.parseMarket(event, market);
    if (!parsed) {
      throw new BadRequestException(`Não é um mercado Up/Down de 5m/15m: ${slug}`);
    }

    const context = await this.buildContext();
    const row = await this.buildRow(parsed, context);
    if (!row) throw new NotFoundException(`Não foi possível montar o mercado ${slug}.`);

    const [up, down] = await Promise.all([
      this.book(parsed.upToken),
      this.book(parsed.downToken),
    ]);
    return { ...row, books: { up, down } };
  }

  // ---------------------------------------------------------------------------
  // Montagem das linhas
  // ---------------------------------------------------------------------------

  private async allRows(): Promise<MarketRow[]> {
    const events = await this.seriesEvents();
    if (!events.length) return [];
    const context = await this.buildContext();

    const candidates: ParsedMarket[] = [];
    const seen = new Set<string>();
    for (const event of events) {
      for (const market of event.markets ?? []) {
        const parsed = this.parseMarket(event, market);
        if (!parsed || seen.has(parsed.slug)) continue;
        seen.add(parsed.slug);
        const msLeft = parsed.endMs - context.now;
        if (msLeft <= 0 || msLeft > HORIZON_MS) continue;
        candidates.push(parsed);
      }
    }

    const rows = await mapLimit(candidates, ROW_CONCURRENCY, (parsed) =>
      this.buildRow(parsed, context),
    );
    return rows
      .filter((row): row is MarketRow => row != null)
      .sort((a, b) => a.secondsLeft - b.secondsLeft || a.asset.localeCompare(b.asset));
  }

  private async buildRow(parsed: ParsedMarket, context: RowContext): Promise<MarketRow | null> {
    const series = context.series[parsed.asset];
    const liveSpot =
      series?.lastPrice ?? lastClose(series?.bars) ?? context.spot[parsed.asset] ?? null;
    const strike = this.resolveStrike(parsed, series, liveSpot);
    const spot = liveSpot ?? strike?.price ?? null;
    const secondsLeft = Math.max((parsed.endMs - context.now) / 1000, 0);

    const valuation = valueUp({
      spot: spot ?? 0,
      strike: strike?.price ?? spot ?? 0,
      secondsLeft,
      returns: series?.returns ?? null,
      barMinutes: series?.barMinutes ?? 1,
      volAnnualPct: clampVol(series?.annualVolPct),
    });

    const [upBook, downBook] = await Promise.all([
      this.book(parsed.upToken),
      this.book(parsed.downToken),
    ]);
    const upPrice = this.executablePrice(upBook, parsed.market, parsed.upIndex);
    const downPrice = this.executablePrice(downBook, parsed.market, parsed.downIndex);
    const hasBook = Boolean(upBook || downBook);
    const bookStatus: BookStatus = hasBook
      ? 'live'
      : upPrice != null || downPrice != null
        ? 'indicative'
        : 'empty';

    const upFair = valuation.fairP;
    const downFair = round4(clampProbability(1 - upFair));

    return {
      id: String(parsed.market.id ?? parsed.slug),
      slug: parsed.slug,
      eventTitle: String(parsed.event.title || parsed.market.question || parsed.slug),
      asset: parsed.asset,
      window: parsed.window,
      endDate: new Date(parsed.endMs).toISOString(),
      secondsLeft: Math.max(0, Math.floor(secondsLeft)),
      up: {
        tokenId: parsed.upToken,
        price: upPrice,
        fairP: upFair,
        edge: edgeOf(upFair, upPrice),
        zScore: valuation.zScore,
      },
      down: {
        tokenId: parsed.downToken,
        price: downPrice,
        fairP: downFair,
        edge: edgeOf(downFair, downPrice),
        zScore: round4(-valuation.zScore),
      },
      bookStatus,
      volume: numberOrNull(parsed.market.volume) ?? numberOrNull(parsed.event.volume),
      liquidity: numberOrNull(parsed.market.liquidity) ?? numberOrNull(parsed.event.liquidity),
      model: valuation.model,
      strike: strike ? round6(strike.price) : null,
      strikeSource: strike ? strike.source : null,
      spot: spot != null ? round6(spot) : null,
      volAnnualPct: valuation.annualVolPct,
      windowStart: new Date(parsed.startMs).toISOString(),
    };
  }

  private async buildContext(): Promise<RowContext> {
    const now = Date.now();
    const seriesList = await Promise.all(PREDICTION_ASSETS.map((asset) => this.bars(asset)));
    const series = {} as Record<PredictionAsset, BarSeries>;
    PREDICTION_ASSETS.forEach((asset, index) => {
      series[asset] = seriesList[index];
    });
    const needsSpot = PREDICTION_ASSETS.some(
      (asset) => series[asset]?.lastPrice == null && lastClose(series[asset]?.bars) == null,
    );
    const spot = needsSpot ? await this.spotUsd() : {};
    return { now, series, spot };
  }

  // ---------------------------------------------------------------------------
  // Strike (referência do início da janela)
  // ---------------------------------------------------------------------------

  /**
   * Referência da janela = preço no instante `startMs`.
   * 1) barra de 1 min cujo open é o início da janela (ou o close imediatamente
   *    anterior, dentro da tolerância);
   * 2) enquanto a janela não abriu (ou sem barra), usa o spot atual como
   *    aproximação e sinaliza `strikeSource = 'spot'`;
   * 3) o valor encontrado é memorizado por slug — a referência não muda.
   */
  private resolveStrike(
    parsed: ParsedMarket,
    series: BarSeries | undefined,
    spot: number | null,
  ): { price: number; source: 'window' | 'spot' } | null {
    const cached = this.strikes.get(parsed.slug);
    if (cached) return { price: cached.price, source: cached.source };

    if (parsed.startMs <= Date.now()) {
      const price = priceAt(series?.bars ?? [], parsed.startMs);
      if (price != null) {
        const resolved = { price, source: 'window' as const };
        this.strikes.set(parsed.slug, { ...resolved, at: Date.now() });
        this.pruneStrikes();
        return resolved;
      }
    }

    if (spot != null && spot > 0) return { price: spot, source: 'spot' };
    return null;
  }

  private pruneStrikes(): void {
    if (this.strikes.size < 400) return;
    const cutoff = Date.now() - 3 * 60 * 60 * 1000;
    for (const [slug, entry] of this.strikes) {
      if (entry.at < cutoff) this.strikes.delete(slug);
    }
  }

  // ---------------------------------------------------------------------------
  // Fontes de dados
  // ---------------------------------------------------------------------------

  /**
   * Eventos das 8 séries (4 ativos × 2 janelas). Requisições independentes:
   * a falha de uma série não derruba as demais.
   */
  private async seriesEvents(): Promise<GammaEvent[]> {
    const pairs = PREDICTION_ASSETS.flatMap((asset) =>
      PREDICTION_WINDOWS.map((window) => ({ asset, window })),
    );
    const results = await Promise.allSettled(
      pairs.map(({ asset, window }) =>
        this.cached(`series:${asset}:${window}`, CACHE_TTL_MS, () =>
          this.fetchSeries(asset, window),
        ),
      ),
    );

    const events: GammaEvent[] = [];
    let failures = 0;
    for (const result of results) {
      if (result.status === 'fulfilled') events.push(...result.value);
      else failures += 1;
    }
    if (failures === results.length) {
      this.logger.warn('Gamma API indisponível: nenhuma série Up/Down carregada.');
    }
    return events;
  }

  private async fetchSeries(
    asset: PredictionAsset,
    window: PredictionWindow,
  ): Promise<GammaEvent[]> {
    const url =
      `${GAMMA_API}/events?limit=${SERIES_EVENT_LIMIT}` +
      '&active=true&closed=false&order=endDate&ascending=true' +
      `&series_slug=${encodeURIComponent(ASSETS[asset].series[window])}` +
      `&end_date_min=${encodeURIComponent(new Date().toISOString())}`;
    const payload = await this.fetchJson<GammaEvent[] | null>(url);
    return Array.isArray(payload) ? payload : [];
  }

  private async marketBySlug(slug: string): Promise<GammaMarket | null> {
    return this.cached(`market:${slug}`, CACHE_TTL_MS, async () => {
      try {
        const payload = await this.fetchJson<GammaMarket[] | null>(
          `${GAMMA_API}/markets?slug=${encodeURIComponent(slug)}`,
        );
        return Array.isArray(payload) && payload.length ? payload[0] : null;
      } catch {
        return null;
      }
    });
  }

  /** Spot USD (CoinGecko) — só usado quando não há candle do Binance. */
  private async spotUsd(): Promise<Partial<Record<PredictionAsset, number>>> {
    return this.cached('spot:usd', CACHE_TTL_MS, async () => {
      const prices: Partial<Record<PredictionAsset, number>> = {};
      try {
        const ids = PREDICTION_ASSETS.map((asset) => ASSETS[asset].coingecko).join(',');
        const payload = await this.fetchJson<Record<string, { usd?: number }>>(
          `${COINGECKO_API}/simple/price?ids=${ids}&vs_currencies=usd`,
        );
        for (const asset of PREDICTION_ASSETS) {
          const price = Number(payload?.[ASSETS[asset].coingecko]?.usd);
          if (price > 0) prices[asset] = price;
        }
      } catch (error) {
        this.logger.debug(
          `CoinGecko spot indisponível: ${error instanceof Error ? error.message : 'erro'}`,
        );
      }
      return prices;
    });
  }

  /**
   * Candles para o HAR: Binance 1 min (60 barras) e, se falhar, CoinGecko
   * market_chart de 1 dia (granularidade 5 min).
   */
  private async bars(asset: PredictionAsset): Promise<BarSeries> {
    return this.cached(`bars:${asset}`, CACHE_TTL_MS, async () => {
      try {
        const payload = await this.fetchJson<unknown[][]>(
          `${BINANCE_API}/klines?symbol=${ASSETS[asset].binance}&interval=1m&limit=60`,
        );
        const { bars, lastPrice } = parseKlines(payload);
        if (bars.length >= 16) return buildSeries('binance', bars, 1, lastPrice);
      } catch (error) {
        this.logger.debug(
          `Binance indisponível para ${asset}: ${error instanceof Error ? error.message : 'erro'}`,
        );
      }

      try {
        const payload = await this.fetchJson<{ prices?: Array<[number, number]> }>(
          `${COINGECKO_API}/coins/${ASSETS[asset].coingecko}/market_chart?vs_currency=usd&days=1`,
        );
        const bars = (payload?.prices ?? [])
          .filter((point) => Array.isArray(point) && Number(point[1]) > 0)
          .map((point) => ({ ts: Number(point[0]), open: null, close: Number(point[1]) }));
        if (bars.length >= 16) {
          return buildSeries('coingecko', bars, 5, bars[bars.length - 1].close);
        }
      } catch (error) {
        this.logger.debug(
          `CoinGecko candles indisponível para ${asset}: ${error instanceof Error ? error.message : 'erro'}`,
        );
      }

      return {
        source: 'none',
        bars: [],
        returns: [],
        barMinutes: 1,
        annualVolPct: null,
        lastPrice: null,
      };
    });
  }

  // ---------------------------------------------------------------------------
  // Parsing e utilidades
  // ---------------------------------------------------------------------------

  private parseMarket(event: GammaEvent, market: GammaMarket): ParsedMarket | null {
    const slug = String(market.slug || event.slug || '')
      .trim()
      .toLowerCase();
    if (!slug || !slug.includes('updown')) return null;

    const config = market.cryptoMarketConfig;
    const asset = assetOf(config?.asset) ?? assetOf(slug.split('-')[0]);
    if (!asset) return null;

    const window = windowOf(config?.duration) ?? windowFromSlug(slug);
    if (!window) return null;

    const endMs = Date.parse(String(market.endDate || event.endDate || ''));
    if (!Number.isFinite(endMs)) return null;

    const startRaw = event.startTime || market.startTime || market.eventStartTime;
    const startParsed = startRaw ? Date.parse(startRaw) : NaN;
    const startMs = Number.isFinite(startParsed)
      ? startParsed
      : endMs - WINDOW_SECONDS[window] * 1000;

    const tokens = parseStringArray(market.clobTokenIds);
    const outcomes = parseStringArray(market.outcomes);
    const upIndex = indexOfOutcome(outcomes, 'up');
    const downIndex = indexOfOutcome(outcomes, 'down');
    const upToken = tokens[upIndex >= 0 ? upIndex : 0];
    const downToken = tokens[downIndex >= 0 ? downIndex : 1];
    if (!upToken || !downToken || upToken === downToken) return null;

    return {
      slug,
      asset,
      window,
      endMs,
      startMs,
      upToken,
      downToken,
      upIndex,
      downIndex,
      event,
      market,
    };
  }

  /**
   * Preço executável de um outcome: melhor ask do livro (custo de comprar) e,
   * na falta de asks, o melhor bid. Sem livro, tenta o indicativo da Gamma
   * (bestAsk/bestBid/lastTradePrice/outcomePrices).
   */
  private executablePrice(
    book: OrderBook | null,
    market: GammaMarket,
    outcomeIndex: number,
  ): number | null {
    const bookPrice = bestAsk(book) ?? bestBid(book);
    if (bookPrice != null) return round4(bookPrice);
    return gammaPrice(market, outcomeIndex);
  }

  private normalizeAssetFilter(raw?: string): PredictionAsset | undefined {
    const value = String(raw ?? '')
      .trim()
      .toUpperCase();
    if (!value) return undefined;
    const asset = assetOf(value);
    if (!asset) {
      throw new BadRequestException(
        `Ativo inválido: ${raw}. Use ${PREDICTION_ASSETS.join(', ')}.`,
      );
    }
    return asset;
  }

  private normalizeWindowFilter(raw?: string): PredictionWindow | undefined {
    const value = String(raw ?? '')
      .trim()
      .toLowerCase();
    if (!value) return undefined;
    const window = windowOf(value);
    if (!window) {
      throw new BadRequestException(
        `Janela inválida: ${raw}. Use ${PREDICTION_WINDOWS.map((w) => WINDOW_LABELS[w]).join(' ou ')}.`,
      );
    }
    return window;
  }

  private async fetchJson<T>(url: string, timeoutMs = FETCH_TIMEOUT_MS): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, {
        signal: controller.signal,
        headers: {
          accept: 'application/json',
          'user-agent': 'wsi-invest-ai/1.0 (prediction desk)',
        },
      });
      const text = await response.text();
      if (!text) throw new Error(`HTTP ${response.status} sem corpo`);
      return JSON.parse(text) as T;
    } finally {
      clearTimeout(timer);
    }
  }

  /** Cache com TTL e deduplicação de cargas em voo. */
  private cached<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
    const now = Date.now();
    const hit = this.cache.get(key);
    if (hit?.promise) return hit.promise as Promise<T>;
    if (hit?.value !== undefined && now - hit.at < ttlMs) return Promise.resolve(hit.value as T);

    const promise = load().then(
      (value) => {
        this.cache.set(key, { at: Date.now(), value });
        return value;
      },
      (error) => {
        this.cache.delete(key);
        throw error;
      },
    );
    this.cache.set(key, { at: now, promise });
    this.pruneCache();
    return promise;
  }

  private pruneCache(): void {
    if (this.cache.size < 400) return;
    const cutoff = Date.now() - 2 * 60 * 1000;
    for (const [key, entry] of this.cache) {
      if (!entry.promise && entry.at < cutoff) this.cache.delete(key);
    }
  }
}

interface CacheEntry {
  at: number;
  value?: unknown;
  promise?: Promise<unknown>;
}

// -----------------------------------------------------------------------------
// Helpers puros
// -----------------------------------------------------------------------------

async function mapLimit<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(Math.max(limit, 1), items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await fn(items[index]);
    }
  });
  await Promise.all(workers);
  return results;
}

function assetOf(raw: unknown): PredictionAsset | null {
  const value = String(raw ?? '')
    .trim()
    .toUpperCase();
  const aliases: Record<string, PredictionAsset> = {
    BTC: 'BTC',
    BITCOIN: 'BTC',
    ETH: 'ETH',
    ETHEREUM: 'ETH',
    SOL: 'SOL',
    SOLANA: 'SOL',
    XRP: 'XRP',
    RIPPLE: 'XRP',
  };
  return aliases[value] ?? null;
}

function windowOf(raw: unknown): PredictionWindow | null {
  const value = String(raw ?? '')
    .trim()
    .toLowerCase();
  if (value === '5m' || value === '5' || value === '5min') return '5m';
  if (value === '15m' || value === '15' || value === '15min') return '15m';
  return null;
}

function windowFromSlug(slug: string): PredictionWindow | null {
  const match = /-(5m|15m)-\d+$/.exec(slug);
  return match ? (match[1] as PredictionWindow) : null;
}

function parseStringArray(value: unknown): string[] {
  if (Array.isArray(value)) return value.map((item) => String(item));
  if (typeof value === 'string') {
    const text = value.trim();
    if (!text.startsWith('[')) return [];
    try {
      const parsed = JSON.parse(text) as unknown;
      return Array.isArray(parsed) ? parsed.map((item) => String(item)) : [];
    } catch {
      return [];
    }
  }
  return [];
}

function indexOfOutcome(outcomes: string[], expected: 'up' | 'down'): number {
  return outcomes.findIndex((outcome) => outcome.trim().toLowerCase() === expected);
}

function parseKlines(payload: unknown): { bars: PriceBar[]; lastPrice: number | null } {
  if (!Array.isArray(payload) || !payload.length) return { bars: [], lastPrice: null };

  // O último candle do Binance ainda está aberto — o close dele é o preço
  // corrente (spot), mas o HAR usa só barras fechadas.
  const lastRow = payload[payload.length - 1];
  const lastPrice = Array.isArray(lastRow) ? Number(lastRow[4]) : NaN;
  const rows = payload.slice(0, Math.max(payload.length - 1, 0));

  const bars: PriceBar[] = [];
  for (const row of rows) {
    if (!Array.isArray(row)) continue;
    const ts = Number(row[0]);
    const open = Number(row[1]);
    const close = Number(row[4]);
    if (!Number.isFinite(ts) || !Number.isFinite(close) || close <= 0) continue;
    bars.push({
      ts,
      open: Number.isFinite(open) && open > 0 ? open : null,
      close,
    });
  }
  return {
    bars,
    lastPrice: Number.isFinite(lastPrice) && lastPrice > 0 ? lastPrice : null,
  };
}

function buildSeries(
  source: BarSeries['source'],
  bars: PriceBar[],
  barMinutes: number,
  lastPrice: number | null,
): BarSeries {
  const returns: number[] = [];
  for (let i = 1; i < bars.length; i += 1) {
    const previous = bars[i - 1].close;
    const current = bars[i].close;
    if (previous > 0 && current > 0) returns.push(Math.log(current / previous));
  }
  return {
    source,
    bars,
    returns,
    barMinutes,
    annualVolPct: annualizedVolPct(returns, barMinutes),
    lastPrice,
  };
}

function lastClose(bars: PriceBar[] | undefined): number | null {
  if (!bars?.length) return null;
  const close = bars[bars.length - 1].close;
  return Number.isFinite(close) && close > 0 ? close : null;
}

/**
 * Preço no instante `ts`: open da barra que começa exatamente em `ts`; senão o
 * close da última barra anterior, se estiver dentro da tolerância.
 */
function priceAt(bars: PriceBar[], ts: number): number | null {
  let exact: PriceBar | undefined;
  let previous: PriceBar | undefined;
  for (const bar of bars) {
    if (bar.ts === ts) exact = bar;
    else if (bar.ts < ts) previous = bar;
  }
  if (exact) {
    const price = exact.open ?? exact.close;
    return price > 0 ? price : null;
  }
  if (!previous) return null;
  if (ts - previous.ts > STRIKE_TOLERANCE_MS) return null;
  return previous.close > 0 ? previous.close : null;
}

function gammaPrice(market: GammaMarket, outcomeIndex: number): number | null {
  const candidates: unknown[] = [market.bestAsk, market.bestBid, market.lastTradePrice];
  const outcomePrices = parseStringArray(market.outcomePrices);
  if (outcomeIndex >= 0 && outcomeIndex < outcomePrices.length) {
    candidates.push(outcomePrices[outcomeIndex]);
  }
  for (const candidate of candidates) {
    const price = Number(candidate);
    if (Number.isFinite(price) && price > 0 && price < 1) return round4(price);
  }
  return null;
}

function numberOrNull(value: unknown): number | null {
  if (value == null || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function clampVol(value: number | null | undefined): number {
  if (value == null || !Number.isFinite(value)) return DEFAULT_VOL_PCT;
  return Math.min(MAX_VOL_PCT, Math.max(MIN_VOL_PCT, value));
}

function round6(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}
