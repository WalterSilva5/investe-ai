/**
 * Utilidades puras do RAG: embedding local determinístico (zero custo),
 * similaridade de cosseno e chunking. Sem rede, sem quota — seguro em testes.
 *
 * O embedding local é um hash de tokens em um vetor denso de dimensão fixa
 * (ponderado por TF e normalizado L2). Não compete com embeddings de modelo,
 * mas separa bem tópicos distintos e serve de fallback quando o provedor
 * não está configurado (AI_EMBEDDINGS_MODE=provider).
 */

export const LOCAL_EMBEDDING_DIM = 256;

/** Normaliza e quebra o texto em tokens alfanuméricos (com acentos). */
export function tokenize(text: string): string[] {
  return String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length > 1);
}

/** Hash FNV-1a de 32 bits (determinístico entre processos). */
export function hashToken(token: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < token.length; i++) {
    hash ^= token.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Embedding local determinístico: cada token vota (com sinal ±1 derivado do
 * hash) nos buckets `dim`, com peso TF; o vetor final é normalizado L2.
 */
export function embedLocal(text: string, dim = LOCAL_EMBEDDING_DIM): number[] {
  const vector = new Array<number>(dim).fill(0);
  const tokens = tokenize(text);
  if (!tokens.length) return vector;
  const freq = new Map<string, number>();
  for (const token of tokens) freq.set(token, (freq.get(token) ?? 0) + 1);
  for (const [token, count] of freq) {
    const hash = hashToken(token);
    const bucket = hash % dim;
    const sign = hash % 2 === 0 ? 1 : -1;
    vector[bucket] += sign * (1 + Math.log(count));
  }
  const norm = Math.sqrt(vector.reduce((acc, value) => acc + value * value, 0));
  if (norm === 0) return vector;
  return vector.map((value) => value / norm);
}

/** Cosseno entre dois vetores (0 quando algum é nulo). */
export function cosineSimilarity(a: number[], b: number[]): number {
  const n = Math.min(a.length, b.length);
  if (n === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < n; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

/** Quebra o texto em pedaços de ~maxChars sem cortar palavras. */
export function chunkText(text: string, maxChars = 1200): string[] {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  if (clean.length <= maxChars) return [clean];
  const chunks: string[] = [];
  let rest = clean;
  while (rest.length > maxChars) {
    let cut = rest.lastIndexOf(' ', maxChars);
    if (cut < maxChars * 0.4) cut = maxChars;
    chunks.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) chunks.push(rest);
  return chunks.filter(Boolean);
}

/** Parse tolerante do vetor JSON persistido (retorna [] se inválido). */
export function parseVector(raw: unknown): number[] {
  try {
    const value = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!Array.isArray(value)) return [];
    return value.filter((item) => typeof item === 'number' && Number.isFinite(item));
  } catch {
    return [];
  }
}
