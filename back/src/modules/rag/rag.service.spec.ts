import { RagService } from './rag.service';
import { embedLocal } from './embeddings.util';

/**
 * RAG híbrido com mocks (sem rede, sem quota, sem banco real).
 * O EmbeddingService é mockado com o embedding local determinístico;
 * o Prisma é um fake em memória.
 */
describe('RagService (busca híbrida vetor + textual)', () => {
  const tenantId = 'tenant-rag-test';

  function makePrisma(docs: Array<{ id: string; title: string; body: string; tags?: string | null }> = []) {
    const embeddings = new Map<string, Record<string, unknown>>();
    return {
      embedding: {
        upsert: jest.fn(async ({ where, create, update }: { where: { tenantId_source_refId: { refId: string } }; create: Record<string, unknown>; update: Record<string, unknown> }) => {
          const key = where.tenantId_source_refId.refId;
          const row = { ...(embeddings.get(key) ?? {}), ...create, ...update };
          embeddings.set(key, row);
          return row;
        }),
        findMany: jest.fn(async () => [...embeddings.values()]),
        deleteMany: jest.fn(async () => ({ count: 0 })),
      },
      document: {
        findMany: jest.fn(async ({ where }: { where?: { OR?: Array<Record<string, { contains: string }>> } }) => {
          const term = where?.OR?.[0] ? Object.values(where.OR[0])[0].contains : '';
          return docs.filter((d) => `${d.title} ${d.body} ${d.tags ?? ''}`.includes(term));
        }),
      },
      memory: { findMany: jest.fn(async () => []) },
      __embeddings: embeddings,
    };
  }

  function makeService(prisma: ReturnType<typeof makePrisma>) {
    const embeddings = { embed: jest.fn(async (_t: string, text: string) => ({ vector: embedLocal(text), dim: 256, mode: 'local' as const })) };
    const service = new RagService(prisma as never, embeddings as never);
    return { service, embeddings };
  }

  it('indexa e recupera por vetor mesmo sem sobreposição de palavras (sinônimo)', async () => {
    const prisma = makePrisma([{ id: 'doc1', title: 'Juros altos', body: 'a taxa selic subiu e o banco central manteve o aperto monetário' }]);
    const { service } = makeService(prisma);
    await service.indexDocument(tenantId, 'doc1', 'Juros altos', 'a taxa selic subiu e o banco central manteve o aperto monetário');

    // "aperto monetário do BC" não aparece literal; vetor deve achar mesmo assim.
    const { hits, mode } = await service.searchDocuments(tenantId, 'aperto monetário do BC');
    expect(mode).toBe('hybrid');
    expect(hits.some((h) => h.refId === 'doc1')).toBe(true);
  });

  it('cai para textual quando não há embeddings indexados', async () => {
    const prisma = makePrisma([{ id: 'doc9', title: 'Plano viagem', body: 'guardar dinheiro para a viagem de julho' }]);
    const { service } = makeService(prisma);
    // sources só-documento: sem vetor indexado e sem aulas, o textual assume.
    const { hits, mode } = await service.hybridSearch(tenantId, 'viagem', { sources: ['document'], limit: 8 });
    expect(mode).toBe('textual');
    expect(hits.some((h) => h.refId === 'doc9')).toBe(true);
  });

  it('cai para textual quando o embedding falha (quota/rede)', async () => {
    const prisma = makePrisma([{ id: 'doc7', title: 'Reserva', body: 'reserva de emergência em tesouro selic' }]);
    const embeddings = { embed: jest.fn(async () => { throw new Error('quota esgotada'); }) };
    const service = new RagService(prisma as never, embeddings as never);
    const { hits, mode } = await service.searchDocuments(tenantId, 'reserva');
    expect(mode).toBe('textual');
    expect(hits.some((h) => h.refId === 'doc7')).toBe(true);
  });

  it('query vazia retorna vazio sem consultar embeddings', async () => {
    const prisma = makePrisma();
    const { service, embeddings } = makeService(prisma);
    const { hits } = await service.searchDocuments(tenantId, '   ');
    expect(hits).toEqual([]);
    expect(embeddings.embed).not.toHaveBeenCalled();
  });
});
