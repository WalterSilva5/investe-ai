import { Global, Module } from '@nestjs/common';
import { AiProviderModule } from '../ai-provider/ai-provider.module';
import { EmbeddingService } from './embeddings.service';
import { RagService } from './rag.service';

/** RAG com embeddings (documentos + memórias + aulas). Global: indexação best-effort e busca híbrida. */
@Global()
@Module({
  imports: [AiProviderModule],
  providers: [EmbeddingService, RagService],
  exports: [EmbeddingService, RagService],
})
export class RagModule {}
