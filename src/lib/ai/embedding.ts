import { createOpenAI } from "@ai-sdk/openai";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { embedMany, type EmbeddingModel } from "ai";
import { EMBEDDING_DIMENSIONS } from "@/db/schema";
import { DEFAULT_OLLAMA_BASE_URL } from "./provider";
import type { ProviderId } from "./provider-id";

/**
 * The embedding model each provider uses. Anthropic has no embedding API, so with it
 * posting search falls back to keywords only.
 */
export const EMBEDDING_MODEL: Record<ProviderId, string | null> = {
  ollama: "nomic-embed-text",
  openai: "text-embedding-3-small",
  anthropic: null,
};

/** Postings are stored as documents; a search is embedded as a query. */
export type EmbedPurpose = "document" | "query";

export type Embedder = {
  /** Stored with every chunk, e.g. "ollama:nomic-embed-text": search only compares like with like. */
  id: string;
  embed(values: string[], purpose: EmbedPurpose): Promise<number[][]>;
};

/**
 * nomic-embed-text is trained with task prefixes: without them, queries and documents
 * land in different parts of the space and retrieval gets worse.
 */
const NOMIC_PREFIX: Record<EmbedPurpose, string> = {
  document: "search_document: ",
  query: "search_query: ",
};

export class EmbeddingDimensionError extends Error {
  constructor(id: string, got: number) {
    super(
      `${id} returned ${got}-dimension vectors; posting search stores ${EMBEDDING_DIMENSIONS}.`,
    );
    this.name = "EmbeddingDimensionError";
  }
}

/** Build an embedder for a provider, or null when the provider has no embedding model. */
export function getEmbedder({
  provider,
  apiKey,
  model: modelOverride,
}: {
  provider: ProviderId;
  /** OpenAI only. Never stored or logged. */
  apiKey?: string;
  /** For tests. */
  model?: EmbeddingModel;
}): Embedder | null {
  const modelId = EMBEDDING_MODEL[provider];
  if (!modelId) return null;
  const id = `${provider}:${modelId}`;

  let model: EmbeddingModel;
  let dimensions: number | undefined;
  let prefix: Record<EmbedPurpose, string> | undefined;
  if (provider === "openai") {
    model = modelOverride ?? createOpenAI({ apiKey }).embeddingModel(modelId);
    // text-embedding-3 models are trained to be shortened (Matryoshka); 1536 → 768.
    dimensions = EMBEDDING_DIMENSIONS;
  } else {
    model =
      modelOverride ??
      createOpenAICompatible({
        name: "ollama",
        baseURL: process.env.OLLAMA_BASE_URL || DEFAULT_OLLAMA_BASE_URL,
      }).embeddingModel(modelId);
    prefix = NOMIC_PREFIX;
  }

  return {
    id,
    async embed(values, purpose) {
      if (values.length === 0) return [];
      const { embeddings } = await embedMany({
        model,
        values: prefix ? values.map((v) => prefix[purpose] + v) : values,
        dimensions,
        maxParallelCalls: 2,
      });
      for (const e of embeddings) {
        if (e.length !== EMBEDDING_DIMENSIONS) {
          throw new EmbeddingDimensionError(id, e.length);
        }
      }
      return embeddings;
    },
  };
}
