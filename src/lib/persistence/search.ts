import "server-only";
import { and, asc, eq, inArray, isNotNull, sql, type SQL } from "drizzle-orm";
import { getDb } from "@/db";
import { analyses, postingChunks, postings } from "@/db/schema";
import type { ApplicationStatus } from "@/lib/application-status";

export type SearchFilters = {
  /** Only postings with one of these statuses. */
  status?: ApplicationStatus[];
  /** ISO 3166-1 alpha-2, as extraction stores it. */
  country?: string;
};

export type ChunkRow = {
  id: string;
  postingId: string;
  analysisId: string;
  kind: "requirement" | "section";
  text: string;
};

/** How many candidates each retriever hands to fusion. */
export const CANDIDATES = 40;

const columns = {
  id: postingChunks.id,
  postingId: postingChunks.postingId,
  analysisId: postingChunks.analysisId,
  kind: postingChunks.kind,
  text: postingChunks.text,
};

/** The workspace filter is the first condition of every query: never search without it. */
function scope(workspaceId: string, filters: SearchFilters): SQL {
  const conditions: SQL[] = [eq(postingChunks.workspaceId, workspaceId)];
  if (filters.status?.length) {
    conditions.push(inArray(postings.status, filters.status));
  }
  if (filters.country) {
    conditions.push(eq(analyses.country, filters.country.toUpperCase()));
  }
  return and(...conditions)!;
}

const base = () =>
  getDb()
    .select(columns)
    .from(postingChunks)
    .innerJoin(postings, eq(postingChunks.postingId, postings.id))
    .innerJoin(analyses, eq(postingChunks.analysisId, analyses.id));

/**
 * Full-text search. The query's words are OR-ed, not AND-ed: a question ("which jobs
 * offer relocation?") rarely has all its words in one chunk. ts_rank_cd then favours
 * chunks that match more of them, close together.
 */
export async function keywordSearch(
  workspaceId: string,
  query: string,
  filters: SearchFilters = {},
  limit = CANDIDATES,
): Promise<ChunkRow[]> {
  const tsquery = sql`replace(plainto_tsquery('english', ${query})::text, '&', '|')::tsquery`;
  return base()
    .where(
      and(scope(workspaceId, filters), sql`${postingChunks.tsv} @@ ${tsquery}`),
    )
    .orderBy(
      sql`ts_rank_cd(${postingChunks.tsv}, ${tsquery}) desc`,
      asc(postingChunks.id),
    )
    .limit(limit);
}

/**
 * Nearest chunks by cosine distance, among those embedded by the same model as the
 * query: vectors from different models are not comparable.
 */
export async function vectorSearch(
  workspaceId: string,
  queryVector: number[],
  embeddingModel: string,
  filters: SearchFilters = {},
  limit = CANDIDATES,
): Promise<ChunkRow[]> {
  const vector = sql`${JSON.stringify(queryVector)}::vector`;
  return base()
    .where(
      and(
        scope(workspaceId, filters),
        isNotNull(postingChunks.embedding),
        eq(postingChunks.embeddingModel, embeddingModel),
      ),
    )
    .orderBy(sql`${postingChunks.embedding} <=> ${vector}`)
    .limit(limit);
}

/** Title and company for the postings in the results, from the chunks' analyses. */
export async function describePostings(analysisIds: string[]) {
  if (analysisIds.length === 0) return [];
  return getDb()
    .select({
      analysisId: analyses.id,
      postingId: postings.id,
      title: sql<
        string | null
      >`coalesce(${analyses.jobTitle}, ${postings.title})`,
      company: analyses.company,
      country: analyses.country,
      status: postings.status,
    })
    .from(analyses)
    .innerJoin(postings, eq(analyses.postingId, postings.id))
    .where(inArray(analyses.id, analysisIds));
}
