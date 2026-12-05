/**
 * Parser robusto de arquivos de corretoras (CEI/B3) — passo 1 seguro.
 *
 * Premissa de segurança: NENHUMA credencial de corretora é coletada ou
 * armazenada. A integração acontece exclusivamente via UPLOAD de arquivo
 * exportado pelo investidor (CEI "Negociação de ativos" ou B3 "Movimentação").
 * O arquivo é processado em memória e apenas as linhas válidas viram
 * registros; o conteúdo bruto nunca é persistido.
 */

export interface BrokerRow {
  date: Date;
  symbol: string;
  side: 'BUY' | 'SELL';
  quantity: number;
  price: number;
  fees: number;
  notes?: string;
  raw?: string;
}

export interface BrokerParseError {
  line: number;
  error: string;
}

export interface BrokerParseResult {
  kind: 'CEI' | 'B3' | 'GENERIC';
  rows: BrokerRow[];
  errors: BrokerParseError[];
}

/** Remove acentos, minúsculas e espaços redundantes para comparar cabeçalhos. */
export function norm(value: string): string {
  return (value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9/ ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const DATE_KEYS = [
  'data do negocio',
  'data negocio',
  'data da operacao',
  'data operacao',
  'data',
  'pregao',
  'trade date',
  'date',
];
const SIDE_KEYS = [
  'tipo de movimentacao',
  'tipo movimentacao',
  'tipo',
  'compra/venda',
  'compra venda',
  'c/v',
  'c v',
  'operacao',
  'side',
  'buy/sell',
  'entrada/saida',
  'entrada saida',
  'movimentacao',
  'debito/credito',
  'debito credito',
];
const SYMBOL_KEYS = [
  'especificacao do titulo',
  'especificacao',
  'codigo',
  'ticker',
  'ativo',
  'papel',
  'symbol',
  'produto',
  'cod negociacao',
  'cod de negociacao',
];
const QTY_KEYS = ['quantidade', 'qtd', 'qtde', 'quantity'];
const PRICE_KEYS = [
  'preco unitario',
  'preco medio',
  'preco',
  'price',
  'unit price',
  'cotacao',
  'preco de exercicio',
  'preco exercicio',
];
const TOTAL_KEYS = [
  'valor da operacao',
  'valor liquido',
  'valor total',
  'valor',
  'total',
  'amount',
];
const FEE_KEYS = ['corretagem', 'emolumentos', 'taxas', 'taxa', 'fees', 'custos'];

function findCol(headers: string[], keys: string[]): number {
  for (const key of keys) {
    const i = headers.indexOf(key);
    if (i >= 0) return i;
  }
  // prefix match (ex.: "data do negocio (pregao)" normalizado)
  for (const key of keys) {
    const i = headers.findIndex((h) => h === key || h.startsWith(`${key} `) || h.endsWith(` ${key}`));
    if (i >= 0) return i;
  }
  return -1;
}

/** Detecta o delimitador mais provável entre ; , \t |. */
export function detectDelimiter(sample: string[]): string {
  const candidates = [';', ',', '\t', '|'];
  let best = ';';
  let bestScore = -1;
  for (const d of candidates) {
    let score = 0;
    for (const line of sample.slice(0, 10)) {
      const parts = splitLine(line, d).length;
      if (parts > 1) score += parts;
    }
    if (score > bestScore) {
      bestScore = score;
      best = d;
    }
  }
  return bestScore > 0 ? best : ';';
}

export function splitLine(line: string, delimiter: string): string[] {
  const out: string[] = [];
  let current = '';
  let quoted = false;
  for (const char of line) {
    if (char === '"') {
      quoted = !quoted;
    } else if (char === delimiter && !quoted) {
      out.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  out.push(current.trim());
  return out;
}

/** "1.234,56" | "1234,56" | "1,234.56" | "R$ 1.234,56" -> number. */
export function parseBrNumber(raw: string): number | null {
  if (raw == null) return null;
  let s = String(raw).trim().replace(/^r\$\s*/i, '').replace(/\s/g, '');
  if (!s || s === '-' || s === '--') return null;
  const negative = /^\(.*\)$/.test(s) || s.startsWith('-');
  s = s.replace(/[()]/g, '').replace(/^-/, '');
  if (!s) return null;
  if (s.includes(',')) {
    s = s.replace(/\./g, '').replace(',', '.');
  }
  const value = Number(s);
  if (!Number.isFinite(value)) return null;
  return negative ? -Math.abs(value) : value;
}

export function parseDateFlexible(raw: string): Date | null {
  const s = (raw || '').trim();
  if (!s) return null;
  let m = s.match(/^(\d{2})[/\-.](\d{2})[/\-.](\d{4})/);
  if (m) {
    const d = new Date(Date.UTC(+m[3], +m[2] - 1, +m[1]));
    return Number.isNaN(d.getTime()) ? null : d;
  }
  m = s.match(/^(\d{4})[/\-.](\d{2})[/\-.](\d{2})/);
  if (m) {
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

function detectSide(raw: string): 'BUY' | 'SELL' | null {
  const v = ` ${norm(raw)} `;
  if (!v.trim()) return null;
  if (/\b(v|venda|vendas|vendido|sell|saida|retirada|debito)\b/.test(v)) return 'SELL';
  if (/\b(c|compra|compras|comprado|buy|entrada|credito|aplicacao|subscricao)\b/.test(v)) return 'BUY';
  return null;
}

function cleanSymbol(raw: string): string {
  const s = (raw || '').toUpperCase().trim();
  if (!s) return '';
  const m = s.match(/[A-Z]{4}\d{1,2}[A-Z]?(?![A-Z0-9])/);
  if (m) return m[0];
  const token = s.split(/[\s\-_/]+/)[0].replace(/[^A-Z0-9]/g, '');
  return token.slice(0, 12);
}

const FOOTER_PREFIXES = ['total', 'saldo', 'resumo', 'subtotal', 'quantidade de registros', 'fim'];

export function parseBrokerageText(content: string): BrokerParseResult {
  const text = (content || '').replace(/^\uFEFF/, '');
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (!lines.length) return { kind: 'GENERIC', rows: [], errors: [] };

  const delimiter = detectDelimiter(lines);
  const headerCells = splitLine(lines[0], delimiter);
  const headerNorm = headerCells.map(norm);
  const hasHeader = headerNorm.some((h) =>
    [...DATE_KEYS, ...SYMBOL_KEYS, ...QTY_KEYS, ...TOTAL_KEYS].some((k) => h === k || h.includes(k)),
  );

  const headers = hasHeader ? headerNorm : [];
  const body = hasHeader ? lines.slice(1) : lines;

  const dateCol = hasHeader ? findCol(headers, DATE_KEYS) : 0;
  const sideCol = hasHeader ? findCol(headers, SIDE_KEYS) : 1;
  const symbolCol = hasHeader ? findCol(headers, SYMBOL_KEYS) : 2;
  const qtyCol = hasHeader ? findCol(headers, QTY_KEYS) : 3;
  const priceCol = hasHeader ? findCol(headers, PRICE_KEYS) : 4;
  const totalCol = hasHeader ? findCol(headers, TOTAL_KEYS) : 5;
  const feeCol = hasHeader ? findCol(headers, FEE_KEYS) : -1;

  const headerJoined = ` ${headers.join(' ')} `;
  const kind: BrokerParseResult['kind'] =
    /especificacao|corretora|data do negocio|tipo de movimentacao/.test(headerJoined)
      ? 'CEI'
      : /instituicao|entrada saida|movimentacao de ativos/.test(headerJoined)
        ? 'B3'
        : 'GENERIC';

  const rows: BrokerRow[] = [];
  const errors: BrokerParseError[] = [];

  body.forEach((line, idx) => {
    const lineNo = idx + (hasHeader ? 2 : 1);
    if (FOOTER_PREFIXES.some((p) => norm(line).startsWith(p))) return;
    const cols = splitLine(line, delimiter);
    const get = (i: number): string => (i >= 0 && i < cols.length ? cols[i] : '');

    try {
      const date = parseDateFlexible(get(dateCol));
      if (!date) throw new Error('data inválida');
      const symbol = cleanSymbol(get(symbolCol));
      if (!symbol) throw new Error('ativo vazio');
      const qty = parseBrNumber(get(qtyCol));
      if (qty == null || !(qty > 0)) throw new Error('quantidade inválida');
      let price = priceCol >= 0 ? parseBrNumber(get(priceCol)) : null;
      const total = totalCol >= 0 ? parseBrNumber(get(totalCol)) : null;
      if ((price == null || !(price >= 0)) && total != null && qty > 0) {
        price = Math.abs(total) / qty;
      }
      if (price == null || !(price >= 0)) throw new Error('preço/valor inválido');
      const feesRaw = feeCol >= 0 ? parseBrNumber(get(feeCol)) : null;
      let side = sideCol >= 0 ? detectSide(get(sideCol)) : null;
      if (!side) {
        // Sem coluna de lado: infere pelo sinal do valor total (crédito = venda).
        side = total != null && total < 0 ? 'BUY' : total != null && total > 0 ? 'SELL' : 'BUY';
      }
      rows.push({
        date,
        symbol,
        side,
        quantity: Math.abs(qty),
        price: Math.abs(price),
        fees: feesRaw != null && feesRaw >= 0 ? feesRaw : 0,
        notes: `${side === 'BUY' ? 'Compra' : 'Venda'} ${symbol} via arquivo ${kind}`,
        raw: line.slice(0, 500),
      });
    } catch (error) {
      errors.push({ line: lineNo, error: error instanceof Error ? error.message : 'linha inválida' });
    }
  });

  return { kind, rows, errors };
}

/** Converte linhas de corretora em pernas de caixa (para o extrato bancário). */
export function brokerRowsToCashLegs(rows: BrokerRow[]): Array<{
  date: Date;
  description: string;
  amount: number;
  type: string;
  raw?: string;
}> {
  return rows.map((r) => {
    const gross = r.quantity * r.price;
    const amount = r.side === 'BUY' ? -(gross + r.fees) : gross - r.fees;
    return {
      date: r.date,
      description: `${r.side === 'BUY' ? 'Compra' : 'Venda'} ${r.symbol} ${r.quantity}x R$ ${r.price.toFixed(2)}`,
      amount: Math.round(amount * 100) / 100,
      type: amount >= 0 ? 'INCOME' : 'EXPENSE',
      raw: r.raw,
    };
  });
}

/**
 * Similaridade de descrição (0..1): normaliza, compara tokens e dá bônus
 * quando o ticker da carteira aparece na descrição do extrato.
 */
export function descriptionSimilarity(description: string, symbol: string, assetName?: string): number {
  const descTokens = new Set(norm(description).split(' ').filter(Boolean));
  if (!descTokens.size) return 0;
  let hits = 0;
  let total = 1;
  const sym = norm(symbol);
  if (sym) {
    total += 2;
    if (norm(description).replace(/\s/g, '').includes(sym.replace(/\s/g, ''))) hits += 2;
  }
  if (assetName) {
    for (const token of norm(assetName).split(' ').filter((t) => t.length > 2)) {
      total += 1;
      if (descTokens.has(token)) hits += 1;
    }
  }
  return total > 0 ? hits / total : 0;
}
