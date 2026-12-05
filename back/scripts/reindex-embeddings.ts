/**
 * Reindexa os embeddings do RAG (documentos + memórias) para todos os tenants.
 *
 * Uso: `npm run rag:reindex` (dentro de back/).
 * - Usa o embedding LOCAL determinístico (zero custo, sem quota).
 * - Aulas (`lessons.content.ts`) são estáticas e calculadas em memória —
 *   este script só conta quantas existem.
 * - Idempotente: upsert por (tenantId, source, refId).
 */
import { PrismaClient } from '@prisma/client';
import { LESSONS } from '../src/modules/teach/lessons.content';
import { embedLocal, LOCAL_EMBEDDING_DIM } from '../src/modules/rag/embeddings.util';

const prisma = new PrismaClient();

async function main() {
  const tenants = await prisma.tenant.findMany({ select: { id: true, slug: true } });
  let documents = 0;
  let memories = 0;

  for (const tenant of tenants) {
    const docs = await prisma.document.findMany({ where: { tenantId: tenant.id } });
    for (const doc of docs) {
      const text = `${doc.title}\n${doc.body ?? ''}`.replace(/\s+/g, ' ').trim().slice(0, 6000);
      if (!text) continue;
      await prisma.embedding.upsert({
        where: { tenantId_source_refId: { tenantId: tenant.id, source: 'document', refId: doc.id } },
        create: {
          tenantId: tenant.id,
          source: 'document',
          refId: doc.id,
          text: text.slice(0, 2000),
          vector: JSON.stringify(embedLocal(text)),
          dim: LOCAL_EMBEDDING_DIM,
        },
        update: {
          text: text.slice(0, 2000),
          vector: JSON.stringify(embedLocal(text)),
          dim: LOCAL_EMBEDDING_DIM,
        },
      });
      documents++;
    }

    const mems = await prisma.memory.findMany({ where: { tenantId: tenant.id } });
    for (const memory of mems) {
      const text = memory.content.replace(/\s+/g, ' ').trim().slice(0, 6000);
      if (!text) continue;
      await prisma.embedding.upsert({
        where: { tenantId_source_refId: { tenantId: tenant.id, source: 'memory', refId: memory.id } },
        create: {
          tenantId: tenant.id,
          source: 'memory',
          refId: memory.id,
          text: text.slice(0, 2000),
          vector: JSON.stringify(embedLocal(text)),
          dim: LOCAL_EMBEDDING_DIM,
        },
        update: {
          text: text.slice(0, 2000),
          vector: JSON.stringify(embedLocal(text)),
          dim: LOCAL_EMBEDDING_DIM,
        },
      });
      memories++;
    }
    console.log(`tenant ${tenant.slug}: ${docs.length} doc(s), ${mems.length} memória(s)`);
  }

  console.log(`Reindex concluído: ${documents} documento(s), ${memories} memória(s), ${LESSONS.length} aula(s, em memória).`);
}

main()
  .catch((error) => {
    console.error('rag:reindex falhou:', error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
