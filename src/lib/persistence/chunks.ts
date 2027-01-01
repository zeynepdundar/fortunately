import "server-only";
import { and, asc, desc, eq, isNull, ne, or, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { analyses, postingChunks, postings, requirements } from "@/db/schema";
import type { ChunkDraft } from "@/lib/rag/chunk";

export type IndexSource = {
  analysisId: string;
  postingId: string;
  workspaceId: string | null;
  postingText: string;
  /** Job title, or the posting's first line when extraction found none. */
  title: string | null;
  requirements: { id: string; text: string }[];
};

/** What chunking needs from a finished analysis; null when it is missing or not done. */
export async function loadIndexSource(
  analysisId: string,
): Promise<IndexSource | null> {
  const db = getDb();
  const [row] = await db
    .select({
      analysisId: analyses.id,
      postingId: postings.id,
      workspaceId: postings.workspaceId,
      postingText: postings.rawText,
      title: sql<
        string | null
      >`coalesce(${analyses.jobTitle}, ${postings.title})`,
    })
    .from(analyses)
    .innerJoin(postings, eq(analyses.postingId, postings.id))
    .where(and(eq(analyses.id, analysisId), eq(analyses.status, "done")))
    .limit(1);
  if (!row) return null;
  const reqs = await db
    .select({ id: requirements.id, text: requirements.text })
    .from(requirements)
    .where(eq(requirements.analysisId, analysisId))
    .orderBy(asc(requirements.position));
  return { ...row, requirements: reqs };
}

/**
 * Replace a posting's chunks with those of one analysis. Delete, then insert: the Neon
 * HTTP driver has no transactions, and a search in between only misses this posting.
 */
export async function replacePostingChunks(
  source: IndexSource,
  chunks: (ChunkDraft & {
    embedding: number[] | null;
    embeddingModel: string | null;
  })[],
): Promise<void> {
  const db = getDb();
  await db
    .delete(postingChunks)
    .where(eq(postingChunks.postingId, source.postingId));
  if (chunks.length === 0) return;
  await db.insert(postingChunks).values(
    chunks.map((c) => ({
      workspaceId: source.workspaceId,
      postingId: source.postingId,
      analysisId: source.analysisId,
      requirementId: c.requirementId,
      kind: c.kind,
      position: c.position,
      text: c.text,
      embedding: c.embedding,
      embeddingModel: c.embeddingModel,
    })),
  );
}

/**
 * For the backfill: the latest finished analysis of every posting whose chunks are
 * missing or come from an older analysis.
 */
export async function listAnalysesToIndex(): Promise<string[]> {
  const db = getDb();
  const rows = await db
    .select({ analysisId: analyses.id, postingId: analyses.postingId })
    .from(analyses)
    .where(eq(analyses.status, "done"))
    .orderBy(desc(analyses.createdAt));
  const seen = new Set<string>();
  const latest = rows.filter((r) =>
    seen.has(r.postingId) ? false : (seen.add(r.postingId), true),
  );
  const indexed = await db
    .selectDistinct({
      postingId: postingChunks.postingId,
      analysisId: postingChunks.analysisId,
    })
    .from(postingChunks);
  const current = new Set(indexed.map((r) => `${r.postingId}:${r.analysisId}`));
  return latest
    .filter((r) => !current.has(`${r.postingId}:${r.analysisId}`))
    .map((r) => r.analysisId);
}

/**
 * Chunks with no embedding, or one from another model or input format: they are not
 * comparable. With what embeddingInput needs.
 */
export async function listChunksToEmbed(embeddingModel: string, limit: number) {
  return getDb()
    .select({
      id: postingChunks.id,
      kind: postingChunks.kind,
      text: postingChunks.text,
      title: sql<
        string | null
      >`coalesce(${analyses.jobTitle}, ${postings.title})`,
    })
    .from(postingChunks)
    .innerJoin(analyses, eq(postingChunks.analysisId, analyses.id))
    .innerJoin(postings, eq(postingChunks.postingId, postings.id))
    .where(
      or(
        isNull(postingChunks.embedding),
        isNull(postingChunks.embeddingModel),
        ne(postingChunks.embeddingModel, embeddingModel),
      ),
    )
    .orderBy(asc(postingChunks.id))
    .limit(limit);
}

export async function setChunkEmbedding(
  id: string,
  embedding: number[],
  embeddingModel: string,
): Promise<void> {
  await getDb()
    .update(postingChunks)
    .set({ embedding, embeddingModel })
    .where(eq(postingChunks.id, id));
}

/** How many chunks each embedding model has; null means keyword-only. */
export async function countChunksByModel() {
  return getDb()
    .select({
      model: postingChunks.embeddingModel,
      chunks: sql<number>`count(*)::int`,
    })
    .from(postingChunks)
    .groupBy(postingChunks.embeddingModel);
}
