import type { Embedder } from "@/lib/ai/embedding";
import {
  loadIndexSource,
  replacePostingChunks,
} from "@/lib/persistence/chunks";
import { chunkPosting, embeddingInput, embeddingKey } from "@/lib/rag/chunk";

export type IndexResult =
  | { status: "indexed"; chunks: number; embedded: boolean }
  | { status: "not_found" };

/**
 * Chunk a finished analysis's posting and store the chunks, with embeddings when an
 * embedder is given and it works. When embedding fails (Ollama without the model, a
 * bad key) the chunks are stored anyway: keyword search still finds them, and the
 * backfill embeds them later.
 */
export async function indexAnalysis(
  analysisId: string,
  embedder: Embedder | null,
): Promise<IndexResult> {
  const source = await loadIndexSource(analysisId);
  if (!source) return { status: "not_found" };
  const drafts = chunkPosting(source);

  let vectors: number[][] | null = null;
  if (embedder && drafts.length > 0) {
    try {
      vectors = await embedder.embed(
        drafts.map((d) => embeddingInput(d, source)),
        "document",
      );
    } catch (error) {
      console.error(
        `[index] could not embed with ${embedder.id}; saved for keyword search only:`,
        error instanceof Error ? error.message : error,
      );
    }
  }

  await replacePostingChunks(
    source,
    drafts.map((d, i) => ({
      ...d,
      embedding: vectors?.[i] ?? null,
      embeddingModel: vectors ? embeddingKey(embedder!.id) : null,
    })),
  );
  return { status: "indexed", chunks: drafts.length, embedded: !!vectors };
}
