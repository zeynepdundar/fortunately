import type { Embedder } from "@/lib/ai/embedding";
import {
  describePostings,
  keywordSearch,
  vectorSearch,
  type ChunkRow,
  type SearchFilters,
} from "@/lib/persistence/search";
import { embeddingKey } from "@/lib/rag/chunk";
import { fuse, groupByPosting, type Retriever } from "@/lib/rag/fuse";

/** Bumped with every change to how search ranks; the retrieval eval records it. */
export const SEARCH_VERSION = "search-v4";

export type SearchMode = "hybrid" | "keyword" | "vector";

export type SearchOptions = {
  workspaceId: string;
  query: string;
  /** Null (Anthropic) or absent: keyword search only. */
  embedder?: Embedder | null;
  filters?: SearchFilters;
  /** How many postings to return. */
  limit?: number;
  chunksPerPosting?: number;
  /** For the retrieval eval, which compares each retriever alone with both. */
  mode?: SearchMode;
};

export type SearchHit = {
  postingId: string;
  analysisId: string;
  title: string | null;
  company: string | null;
  country: string | null;
  status: string;
  score: number;
  chunks: (Pick<ChunkRow, "id" | "kind" | "text"> & {
    score: number;
    foundBy: Retriever[];
  })[];
};

export type SearchResult = {
  /** What actually ran: "keyword" when no embedder was given or embedding the query failed. */
  mode: SearchMode;
  hits: SearchHit[];
};

/**
 * Hybrid posting search: keyword and vector retrieval, fused by rank (RRF), grouped by
 * posting. Keywords catch exact terms ("Kubernetes", "GraphQL"); vectors catch meaning
 * ("moving abroad" → relocation). Without an embedder it is keyword search alone.
 */
export async function searchPostings({
  workspaceId,
  query,
  embedder,
  filters = {},
  limit = 5,
  chunksPerPosting = 3,
  mode = "hybrid",
}: SearchOptions): Promise<SearchResult> {
  const text = query.trim();
  if (!text) return { mode: "keyword", hits: [] };

  // Vector-only without an embedder would find nothing: fall back to keywords.
  const wantKeyword = mode !== "vector" || !embedder;
  const wantVector = mode !== "keyword" && embedder;

  const [keyword, vector] = await Promise.all([
    wantKeyword ? keywordSearch(workspaceId, text, filters) : [],
    wantVector ? vectorCandidates(embedder, workspaceId, text, filters) : null,
  ]);
  const ran: SearchMode =
    vector === null ? "keyword" : wantKeyword ? "hybrid" : "vector";

  const fused = fuse({ keyword, vector: vector ?? [] });
  const groups = groupByPosting(fused, { postings: limit, chunksPerPosting });
  const meta = new Map(
    (await describePostings(groups.map((g) => g.chunks[0].analysisId))).map(
      (m) => [m.postingId, m],
    ),
  );

  return {
    mode: ran,
    hits: groups.flatMap((g) => {
      const m = meta.get(g.postingId);
      if (!m) return [];
      return [
        {
          postingId: g.postingId,
          analysisId: m.analysisId,
          title: m.title,
          company: m.company,
          country: m.country,
          status: m.status,
          score: g.score,
          chunks: g.chunks.map((c) => ({
            id: c.id,
            kind: c.kind,
            text: c.text,
            score: c.score,
            foundBy: c.foundBy,
          })),
        },
      ];
    }),
  };
}

/** Null when the query cannot be embedded: the search goes on with keywords. */
async function vectorCandidates(
  embedder: Embedder,
  workspaceId: string,
  query: string,
  filters: SearchFilters,
): Promise<ChunkRow[] | null> {
  let queryVector: number[];
  try {
    [queryVector] = await embedder.embed([query], "query");
  } catch (error) {
    console.error(
      `[search] could not embed the query with ${embedder.id}; keywords only:`,
      error instanceof Error ? error.message : error,
    );
    return null;
  }
  return vectorSearch(
    workspaceId,
    queryVector,
    embeddingKey(embedder.id),
    filters,
  );
}
