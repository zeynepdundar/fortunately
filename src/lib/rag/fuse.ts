/**
 * Reciprocal rank fusion: combine ranked lists by position, not by score. Keyword
 * ranks (ts_rank) and cosine distances are on different scales, so adding them would
 * need tuning; ranks need none. k = 60 is the constant from the original paper
 * (Cormack et al., 2009): it keeps one list's first place from outweighing agreement.
 */
export const RRF_K = 60;

export type Retriever = "keyword" | "vector";

export type RankedChunk = { id: string };

export type FusedChunk<T extends RankedChunk> = T & {
  score: number;
  /** Which retrievers found it, best first. */
  foundBy: Retriever[];
};

export function fuse<T extends RankedChunk>(
  lists: Partial<Record<Retriever, T[]>>,
  k = RRF_K,
): FusedChunk<T>[] {
  const byId = new Map<string, FusedChunk<T>>();
  for (const [retriever, list] of Object.entries(lists) as [Retriever, T[]][]) {
    list.forEach((chunk, rank) => {
      const found = byId.get(chunk.id) ?? { ...chunk, score: 0, foundBy: [] };
      found.score += 1 / (k + rank + 1);
      found.foundBy.push(retriever);
      byId.set(chunk.id, found);
    });
  }
  return [...byId.values()].sort((a, b) => b.score - a.score);
}

export type PostingHit<T> = {
  postingId: string;
  /** The best chunk's score: a posting ranks by its strongest evidence. */
  score: number;
  chunks: T[];
};

/** Group ranked chunks by posting, keeping each posting's best few chunks in order. */
export function groupByPosting<T extends { postingId: string; score: number }>(
  chunks: T[],
  {
    postings,
    chunksPerPosting,
  }: { postings: number; chunksPerPosting: number },
): PostingHit<T>[] {
  const hits = new Map<string, PostingHit<T>>();
  for (const chunk of chunks) {
    const hit = hits.get(chunk.postingId);
    if (!hit) {
      if (hits.size === postings) continue;
      hits.set(chunk.postingId, {
        postingId: chunk.postingId,
        score: chunk.score,
        chunks: [chunk],
      });
    } else if (hit.chunks.length < chunksPerPosting) {
      hit.chunks.push(chunk);
    }
  }
  return [...hits.values()];
}
