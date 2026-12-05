import { chunkText, cosineSimilarity, embedLocal, hashToken, parseVector, tokenize } from './embeddings.util';

describe('embeddings.util (RAG local, zero custo)', () => {
  it('tokeniza normalizando acentos e caixa', () => {
    expect(tokenize('Renda Fixa: CDB e LCI!')).toEqual(['renda', 'fixa', 'cdb', 'lci']);
  });

  it('hash é determinístico', () => {
    expect(hashToken('selic')).toBe(hashToken('selic'));
    expect(hashToken('selic')).not.toBe(hashToken('cdi'));
  });

  it('embedding local é determinístico, denso-normalizado e separa tópicos', () => {
    const a = embedLocal('selic taxa de juros banco central');
    const b = embedLocal('selic taxa de juros banco central');
    const c = embedLocal('receita de bolo de chocolate com cobertura');
    expect(a).toEqual(b);
    expect(a.length).toBe(256);
    const norm = Math.sqrt(a.reduce((acc, v) => acc + v * v, 0));
    expect(norm).toBeCloseTo(1, 6);
    // textos idênticos ~1; tópicos distintos bem abaixo
    expect(cosineSimilarity(a, b)).toBeCloseTo(1, 6);
    expect(cosineSimilarity(a, c)).toBeLessThan(0.5);
  });

  it('cosseno retorna 0 com vetor nulo', () => {
    expect(cosineSimilarity([0, 0, 0], [1, 2, 3])).toBe(0);
    expect(cosineSimilarity([], [])).toBe(0);
  });

  it('chunkText quebra sem cortar palavras e preserva conteúdo', () => {
    const text = 'alpha beta gamma delta epsilon zeta eta theta iota kappa';
    const chunks = chunkText(text, 20);
    expect(chunks.join(' ')).toBe(text);
    expect(chunks.every((c) => c.length <= 20)).toBe(true);
    expect(chunkText('')).toEqual([]);
  });

  it('parseVector tolera lixo', () => {
    expect(parseVector('[1,2,3]')).toEqual([1, 2, 3]);
    expect(parseVector('lixo')).toEqual([]);
    expect(parseVector(null)).toEqual([]);
  });
});
