/**
 * Livro de ofertas da CLOB da Polymarket — funções puras, sem I/O.
 *
 * O payload cru chega como `{ asks: [{ price: '0.99', size: '9428.73' }],
 * bids: [...] }` (preços/tamanhos em string) ou `{ error: 'No orderbook
 * exists...' }` quando a janela ainda não abriu. Aqui os níveis viram números,
 * valores inválidos são descartados e a ordenação é normalizada:
 * asks do menor para o maior (melhor oferta primeiro) e bids do maior para o
 * menor (melhor compra primeiro).
 */

export interface BookLevel {
  price: number;
  size: number;
}

export interface OrderBook {
  asks: BookLevel[];
  bids: BookLevel[];
}

function toLevel(raw: unknown): BookLevel | null {
  if (Array.isArray(raw)) {
    const price = Number(raw[0]);
    const size = Number(raw[1]);
    return validLevel(price, size);
  }
  if (raw && typeof raw === 'object') {
    const record = raw as Record<string, unknown>;
    const price = Number(record.price);
    const size = Number(record.size);
    return validLevel(price, size);
  }
  return null;
}

function validLevel(price: number, size: number): BookLevel | null {
  if (!Number.isFinite(price) || !Number.isFinite(size)) return null;
  if (price <= 0 || price >= 1) return null; // tick da Polymarket vive em (0,1)
  if (size <= 0) return null;
  return { price, size };
}

/**
 * Normaliza o payload do endpoint `/book` da CLOB.
 * Devolve `null` quando não há livro (erro "No orderbook exists...") ou quando
 * os dois lados vêm vazios.
 */
export function parseBook(payload: unknown): OrderBook | null {
  if (!payload || typeof payload !== 'object') return null;
  const record = payload as Record<string, unknown>;
  if (record.error) return null;

  const asks = parseLevels(record.asks).sort((a, b) => a.price - b.price);
  const bids = parseLevels(record.bids).sort((a, b) => b.price - a.price);

  if (!asks.length && !bids.length) return null;
  return { asks, bids };
}

function parseLevels(raw: unknown): BookLevel[] {
  if (!Array.isArray(raw)) return [];
  const levels: BookLevel[] = [];
  for (const item of raw) {
    const level = toLevel(item);
    if (level) levels.push(level);
  }
  return levels;
}

/** Melhor oferta de venda (menor preço) — custo de comprar o outcome. */
export function bestAsk(book: OrderBook | null | undefined): number | null {
  if (!book?.asks.length) return null;
  return book.asks.reduce((best, level) => Math.min(best, level.price), Infinity);
}

/** Melhor oferta de compra (maior preço) — preço de venda do outcome. */
export function bestBid(book: OrderBook | null | undefined): number | null {
  if (!book?.bids.length) return null;
  return book.bids.reduce((best, level) => Math.max(best, level.price), -Infinity);
}

/** Preço médio entre melhor compra e melhor venda (null se um lado faltar). */
export function midPrice(book: OrderBook | null | undefined): number | null {
  const ask = bestAsk(book);
  const bid = bestBid(book);
  if (ask == null || bid == null) return null;
  return (ask + bid) / 2;
}

/** Spread absoluto em unidades de probabilidade. */
export function spread(book: OrderBook | null | undefined): number | null {
  const ask = bestAsk(book);
  const bid = bestBid(book);
  if (ask == null || bid == null) return null;
  return ask - bid;
}

/**
 * Preço médio (VWAP) para comprar `size` cotas caminhando no livro.
 * `levels` deve vir na ordem de execução (asks crescentes ou bids decrescentes).
 * Devolve `null` se a profundidade não cobre o tamanho pedido — para aceitar
 * preenchimento parcial use `fillAtSize`.
 */
export function averageFillPrice(levels: BookLevel[], size: number): number | null {
  const filled = fillAtSize(levels, size);
  if (!filled) return null;
  if (filled.size + 1e-9 < size) return null;
  return filled.avgPrice;
}

/**
 * Execução de `size` cotas: devolve tamanho efetivamente preenchido, custo e
 * preço médio. Diferente de `averageFillPrice`, aceita preenchimento parcial —
 * útil para o paper desk medir liquidez real.
 */
export function fillAtSize(
  levels: BookLevel[],
  size: number,
): { size: number; cost: number; avgPrice: number } | null {
  if (!(size > 0) || !levels.length) return null;
  let remaining = size;
  let filled = 0;
  let cost = 0;
  for (const level of levels) {
    const take = Math.min(remaining, level.size);
    cost += take * level.price;
    filled += take;
    remaining -= take;
    if (remaining <= 1e-9) break;
  }
  if (!(filled > 0)) return null;
  return { size: filled, cost, avgPrice: cost / filled };
}

/**
 * Tamanho (cotas) e custo para gastar até `notional` (USDC) no livro,
 * caminhando nos níveis. Aceita preenchimento parcial do último nível.
 */
export function sizeForNotional(
  levels: BookLevel[],
  notional: number,
): { size: number; cost: number; avgPrice: number } | null {
  if (!(notional > 0) || !levels.length) return null;
  let remaining = notional;
  let size = 0;
  let cost = 0;
  for (const level of levels) {
    const levelCost = level.price * level.size;
    if (levelCost <= remaining) {
      size += level.size;
      cost += levelCost;
      remaining -= levelCost;
      continue;
    }
    const take = remaining / level.price;
    size += take;
    cost += take * level.price;
    remaining = 0;
    break;
  }
  if (!(size > 0)) return null;
  return { size, cost, avgPrice: cost / size };
}

/** Notional disponível (USDC) até um preço máximo (asks) ou mínimo (bids). */
export function notionalWithin(
  levels: BookLevel[],
  limitPrice: number,
  side: 'ask' | 'bid',
): number {
  return levels
    .filter((level) => (side === 'ask' ? level.price <= limitPrice : level.price >= limitPrice))
    .reduce((total, level) => total + level.price * level.size, 0);
}
