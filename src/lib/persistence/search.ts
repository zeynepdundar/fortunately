import "server-only";
import {
  and,
  asc,
  desc,
  eq,
  inArray,
  isNotNull,
  sql,
  type SQL,
} from "drizzle-orm";
import { getDb } from "@/db";
import { DOTTED, analyses, postingChunks, postings } from "@/db/schema";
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

/**
 * Equal scores are common in keyword ranking: break ties by newest posting, then by
 * place in the posting, so the same search always returns the same order (random ids
 * would not).
 */
const tieBreak = [desc(postingChunks.createdAt), asc(postingChunks.position)];

const base = () =>
  getDb()
    .select(columns)
    .from(postingChunks)
    .innerJoin(postings, eq(postingChunks.postingId, postings.id))
    .innerJoin(analyses, eq(postingChunks.analysisId, analyses.id));

/**
 * A query word in more than this share of the workspace's chunks says little about
 * which posting is meant ("experience", "team"): it is dropped, as a stopword would be.
 * A word in only a few chunks is never common, so a small workspace keeps its words.
 */
export const COMMON_WORD_SHARE = 0.1;
const MIN_COMMON_CHUNKS = 5;

/**
 * The query's words, stemmed, that appear in the workspace and are not too common there
 * to tell postings apart. When every word that appears is common, the rarest is kept.
 */
export async function distinctiveWords(
  workspaceId: string,
  query: string,
): Promise<string[]> {
  const db = getDb();
  const words = sql`regexp_replace(${query}, ${DOTTED}, ${String.raw`\1 \2`}, 'g')`;
  const lexemes = await db
    .select({
      lexeme: sql<string>`q.lexeme`,
      chunks: sql<number>`count(${postingChunks.id})::int`,
    })
    .from(
      sql`(select unnest(tsvector_to_array(to_tsvector('english', ${words})))) as q(lexeme)`,
    )
    .leftJoin(
      postingChunks,
      and(
        eq(postingChunks.workspaceId, workspaceId),
        sql`${postingChunks.tsv} @@ quote_literal(q.lexeme)::tsquery`,
      ),
    )
    .groupBy(sql`q.lexeme`)
    .orderBy(sql`count(${postingChunks.id})`, sql`q.lexeme`);
  if (lexemes.length === 0) return [];
  const [{ total }] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(postingChunks)
    .where(eq(postingChunks.workspaceId, workspaceId));
  const present = lexemes.filter((l) => l.chunks > 0);
  const limit = Math.max(total * COMMON_WORD_SHARE, MIN_COMMON_CHUNKS);
  const kept = present.filter((l) => l.chunks <= limit);
  return (kept.length ? kept : present.slice(0, 1)).map((l) => l.lexeme);
}

/**
 * Full-text search. The query's words are OR-ed, not AND-ed: a question ("which jobs
 * offer relocation?") rarely has all its words in one chunk. Words common across the
 * workspace are dropped first; ts_rank_cd then favours chunks that match more of the
 * rest, close together.
 */
export async function keywordSearch(
  workspaceId: string,
  query: string,
  filters: SearchFilters = {},
  limit = CANDIDATES,
): Promise<ChunkRow[]> {
  const words = await distinctiveWords(workspaceId, query);
  if (words.length === 0) return [];
  const tsquery = sql`${words.map((w) => `'${w.replace(/'/g, "''")}'`).join(" | ")}::tsquery`;
  return base()
    .where(
      and(scope(workspaceId, filters), sql`${postingChunks.tsv} @@ ${tsquery}`),
    )
    .orderBy(
      sql`ts_rank_cd(${postingChunks.tsv}, ${tsquery}) desc`,
      ...tieBreak,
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
    .orderBy(sql`${postingChunks.embedding} <=> ${vector}`, ...tieBreak)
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
