import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { LESSONS } from '../teach/lessons.content';
import { EmbeddingService } from './embeddings.service';
import { cosineSimilarity, embedLocal, parseVector } from './embeddings.util';

export type RagSource = 'document' | 'memory' | 'lesson';

export interface RagHit {
  source: RagSource;
  refId: string;
  title: string;
  text: string;
  tags?: string | null;
  score: number;
}

/** Quantos embeddings carrega do banco por busca (teto de segurança). */
const MAX_CANDIDATES = 500;

/** Similaridade mínima para o modo vetor aparecer (abaixo disso, só textual). */
const MIN_VECTOR_SCORE = 0.08;

let lessonCache: Array<{ refId: string; title: string; text: string; vector: number[] }> | null = null;

function lessonVectors(): Array<{ refId: string; title: string; text: string; vector: number[] }> {
  if (!lessonCache) {
    lessonCache = LESSONS.map((lesson) => {
      const text = [
        lesson.title,
        lesson.summary,
        ...(lesson.objectives ?? []),
        ...lesson.sections.map((section) => `${section.title}: ${section.text}`),
        ...(lesson.takeaways ?? []),
      ].join('\n');
      return { refId: lesson.id, title: `${lesson.emoji} ${lesson.title}`, text, vector: embedLocal(text) };
    });
  }
  return lessonCache;
}

/**
 * RAG com embeddings em SQLite: o vetor fica em `Embedding.vector` (JSON) e
 * o cosseno é calculado em código. Busca híbrida = vetor + textual, com
 * fallback total para o textual quando não há embeddings ou o vetor falha.
 */
@Injectable()
export class RagService {
  private readonly logger = new Logger(RagService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly embeddings: EmbeddingService,
  ) {}

  // ---------------------------------------------------------------------------
  // Indexação (best-effort: nunca quebra a escrita do documento/memória)
  // ---------------------------------------------------------------------------

  async indexDocument(tenantId: string, documentId: string, title: string, body: string, tags?: string | null): Promise<void> {
    await this.upsert(tenantId, 'document', documentId, `${title}\n${body ?? ''}`.slice(0, 6000));
  }

  async indexMemory(tenantId: string, memoryId: string, content: string): Promise<void> {
    await this.upsert(tenantId, 'memory', memoryId, content.slice(0, 6000));
  }

  async removeFor(tenantId: string, source: RagSource, refId: string): Promise<void> {
    try {
      await this.prisma.embedding.deleteMany({ where: { tenantId, source, refId } });
    } catch (error) {
      this.logger.warn(`Falha ao remover embedding ${source}/${refId}: ${(error as Error).message}`);
    }
  }

  private async upsert(tenantId: string, source: RagSource, refId: string, text: string): Promise<void> {
    try {
      const clean = text.replace(/\s+/g, ' ').trim().slice(0, 6000);
      if (!clean) {
        await this.prisma.embedding.deleteMany({ where: { tenantId, source, refId } });
        return;
      }
      const { vector, dim } = await this.embeddings.embed(tenantId, clean);
      await this.prisma.embedding.upsert({
        where: { tenantId_source_refId: { tenantId, source, refId } },
        create: { tenantId, source, refId, text: clean.slice(0, 2000), vector: JSON.stringify(vector), dim },
        update: { text: clean.slice(0, 2000), vector: JSON.stringify(vector), dim },
      });
    } catch (error) {
      this.logger.warn(`Falha ao indexar ${source}/${refId}: ${(error as Error).message}`);
    }
  }

  // ---------------------------------------------------------------------------
  // Busca híbrida (vetor + textual, com fallback)
  // ---------------------------------------------------------------------------

  /**
   * Busca em documentos + memórias + aulas. Retorna hits ordenados e o modo
   * usado (`hybrid` quando o vetor contribuiu, `textual` no fallback).
   */
  async hybridSearch(
    tenantId: string,
    query: string,
    opts: { sources?: RagSource[]; limit?: number } = {},
  ): Promise<{ hits: RagHit[]; mode: 'hybrid' | 'textual' }> {
    const q = query.trim();
    const limit = Math.min(Math.max(opts.limit ?? 8, 1), 20);
    const sources = opts.sources ?? ['document', 'memory', 'lesson'];
    if (!q) return { hits: [], mode: 'textual' };

    const [vectorHits, textualHits] = await Promise.all([
      this.vectorSearch(tenantId, q, sources, limit).catch((error) => {
        this.logger.warn(`Busca vetorial falhou, usando textual: ${(error as Error).message}`);
        return [] as RagHit[];
      }),
      this.textualSearch(tenantId, q, sources, limit).catch(() => [] as RagHit[]),
    ]);

    if (!vectorHits.length) return { hits: textualHits.slice(0, limit), mode: 'textual' };
    const seen = new Set(vectorHits.map((hit) => `${hit.source}:${hit.refId}`));
    const merged = [...vectorHits];
    for (const hit of textualHits) {
      if (merged.length >= limit) break;
      if (!seen.has(`${hit.source}:${hit.refId}`)) merged.push(hit);
    }
    return { hits: merged.slice(0, limit), mode: 'hybrid' };
  }

  /** Só documentos (formato usado pela tool `search_documents`). */
  async searchDocuments(
    tenantId: string,
    query: string,
    limit = 8,
  ): Promise<{ hits: RagHit[]; mode: 'hybrid' | 'textual' }> {
    return this.hybridSearch(tenantId, query, { sources: ['document', 'lesson'], limit });
  }

  private async vectorSearch(
    tenantId: string,
    query: string,
    sources: RagSource[],
    limit: number,
  ): Promise<RagHit[]> {
    const { vector: queryVector } = await this.embeddings.embed(tenantId, query);
    const scored: RagHit[] = [];

    if (sources.includes('document') || sources.includes('memory')) {
      const rows = await this.prisma.embedding.findMany({
        where: { tenantId, source: { in: sources.filter((s) => s !== 'lesson') } },
        take: MAX_CANDIDATES,
      });
      const meta = await this.resolveMeta(tenantId, rows);
      for (const row of rows) {
        const score = cosineSimilarity(queryVector, parseVector(row.vector));
        if (score < MIN_VECTOR_SCORE) continue;
        const item = meta.get(`${row.source}:${row.refId}`);
        scored.push({
          source: row.source as RagSource,
          refId: row.refId,
          title: item?.title ?? row.refId,
          text: item?.text ?? row.text,
          tags: item?.tags,
          score: Math.round(score * 1000) / 1000,
        });
      }
    }

    if (sources.includes('lesson')) {
      for (const lesson of lessonVectors()) {
        const score = cosineSimilarity(queryVector, lesson.vector);
        if (score < MIN_VECTOR_SCORE) continue;
        scored.push({
          source: 'lesson',
          refId: lesson.refId,
          title: lesson.title,
          text: lesson.text.slice(0, 1200),
          score: Math.round(score * 1000) / 1000,
        });
      }
    }

    return scored.sort((a, b) => b.score - a.score).slice(0, limit);
  }

  private async textualSearch(
    tenantId: string,
    query: string,
    sources: RagSource[],
    limit: number,
  ): Promise<RagHit[]> {
    const hits: RagHit[] = [];
    if (sources.includes('document')) {
      const docs = await this.prisma.document.findMany({
        where: {
          tenantId,
          OR: [{ title: { contains: query } }, { body: { contains: query } }, { tags: { contains: query } }],
        },
        orderBy: { updatedAt: 'desc' },
        take: limit,
      });
      for (const doc of docs) {
        hits.push({ source: 'document', refId: doc.id, title: doc.title, text: doc.body.slice(0, 1200), tags: doc.tags, score: 0 });
      }
    }
    if (sources.includes('memory')) {
      const memories = await this.prisma.memory.findMany({
        where: {
          tenantId,
          OR: [{ content: { contains: query } }, { tags: { contains: query } }, { kind: { contains: query } }],
        },
        orderBy: [{ importance: 'desc' }, { updatedAt: 'desc' }],
        take: limit,
      });
      for (const memory of memories) {
        hits.push({ source: 'memory', refId: memory.id, title: `Memória (${memory.kind})`, text: memory.content.slice(0, 1200), tags: memory.tags, score: 0 });
      }
    }
    if (sources.includes('lesson')) {
      const q = query.toLowerCase();
      for (const lesson of LESSONS) {
        const hay = `${lesson.title} ${lesson.summary} ${lesson.sections.map((s) => `${s.title} ${s.text}`).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) continue;
        hits.push({ source: 'lesson', refId: lesson.id, title: `${lesson.emoji} ${lesson.title}`, text: lesson.summary, score: 0 });
        if (hits.filter((h) => h.source === 'lesson').length >= limit) break;
      }
    }
    return hits.slice(0, limit);
  }

  /** Títulos/textos atuais das origens (o embedding guarda snapshot). */
  private async resolveMeta(
    tenantId: string,
    rows: Array<{ source: string; refId: string }>,
  ): Promise<Map<string, { title: string; text: string; tags?: string | null }>> {
    const meta = new Map<string, { title: string; text: string; tags?: string | null }>();
    const docIds = rows.filter((r) => r.source === 'document').map((r) => r.refId);
    const memIds = rows.filter((r) => r.source === 'memory').map((r) => r.refId);
    if (docIds.length) {
      const docs = await this.prisma.document.findMany({ where: { tenantId, id: { in: docIds } } });
      for (const doc of docs) {
        meta.set(`document:${doc.id}`, { title: doc.title, text: doc.body.slice(0, 1200), tags: doc.tags });
      }
    }
    if (memIds.length) {
      const memories = await this.prisma.memory.findMany({ where: { tenantId, id: { in: memIds } } });
      for (const memory of memories) {
        meta.set(`memory:${memory.id}`, { title: `Memória (${memory.kind})`, text: memory.content.slice(0, 1200), tags: memory.tags });
      }
    }
    return meta;
  }

  /** Reindexa tudo de um tenant (usado pelo script `rag:reindex`). */
  async reindexTenant(tenantId: string): Promise<{ documents: number; memories: number; lessons: number }> {
    const documents = await this.prisma.document.findMany({ where: { tenantId } });
    const memories = await this.prisma.memory.findMany({ where: { tenantId } });
    for (const doc of documents) {
      await this.upsert(tenantId, 'document', doc.id, `${doc.title}\n${doc.body ?? ''}`.slice(0, 6000));
    }
    for (const memory of memories) {
      await this.upsert(tenantId, 'memory', memory.id, memory.content.slice(0, 6000));
    }
    // Aulas são estáticas e calculadas em memória (lessonVectors) — conta fixa.
    return { documents: documents.length, memories: memories.length, lessons: LESSONS.length };
  }
}
