import { Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AiProviderRegistry } from '../ai-provider/ai-provider.registry';
import { LOCAL_EMBEDDING_DIM, cosineSimilarity, embedLocal } from './embeddings.util';

/**
 * Gera vetores de embedding para o RAG.
 *
 * Padrão (zero custo): embedding local determinístico (`embedLocal`).
 * Com `AI_EMBEDDINGS_MODE=provider`, usa o endpoint `/embeddings` do
 * provedor já configurado do tenant (modelo em `AI_EMBEDDING_MODEL`,
 * padrão `text-embedding-3-small`); qualquer falha cai para o local.
 */
@Injectable()
export class EmbeddingService {
  private readonly logger = new Logger(EmbeddingService.name);
  readonly localDim = LOCAL_EMBEDDING_DIM;

  constructor(
    private readonly config: ConfigService,
    @Optional() private readonly registry?: AiProviderRegistry,
  ) {}

  /** Vetor do texto no modo vigente (local por padrão). */
  async embed(tenantId: string, text: string): Promise<{ vector: number[]; dim: number; mode: 'local' | 'provider' }> {
    if (this.useProvider()) {
      try {
        const vector = await this.embedViaProvider(tenantId, text);
        if (vector.length) return { vector, dim: vector.length, mode: 'provider' };
      } catch (error) {
        this.logger.warn(`Embedding via provedor falhou, usando local: ${(error as Error).message}`);
      }
    }
    return { vector: embedLocal(text), dim: this.localDim, mode: 'local' };
  }

  /** Cosseno exposto para o RagService (testável com mocks). */
  similarity(a: number[], b: number[]): number {
    return cosineSimilarity(a, b);
  }

  private useProvider(): boolean {
    return (
      String(this.config.get<string>('AI_EMBEDDINGS_MODE') || 'local').toLowerCase() === 'provider' &&
      Boolean(this.registry)
    );
  }

  private async embedViaProvider(tenantId: string, text: string): Promise<number[]> {
    if (!this.registry) throw new Error('Sem registro de provedores.');
    const resolved = await this.registry.resolve(tenantId);
    const model = this.config.get<string>('AI_EMBEDDING_MODEL') || 'text-embedding-3-small';
    return resolved.provider.embed([text.slice(0, 8000)], model).then((vectors) => vectors[0] ?? []);
  }
}
