import { readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";

export const QUERIES_FILE = path.join(
  process.cwd(),
  "evals",
  "retrieval",
  "queries.json",
);

/**
 * exact: a term the postings contain. meaning: the idea in other words. question: how a
 * person would ask. none: nothing in the postings fits, so the right answer is no result.
 */
export const QueryType = z.enum(["exact", "meaning", "question", "none"]);
export type QueryType = z.infer<typeof QueryType>;

export const LabelledQuery = z.object({
  id: z.string(),
  type: QueryType,
  query: z.string().min(1),
  /** Case number prefixes ("06"), as in evals/cases/06-….json. */
  relevant: z.array(z.string().regex(/^\d{2}$/)),
});
export type LabelledQuery = z.infer<typeof LabelledQuery>;

export function loadQueries(file = QUERIES_FILE): LabelledQuery[] {
  return z.array(LabelledQuery).parse(JSON.parse(readFileSync(file, "utf8")));
}

export const K = 5;

/**
 * Relevant postings in the top k, out of the most that fit there: a query with nine
 * relevant postings scores 100% when the top 5 are all relevant.
 */
export function recallAtK(ranked: string[], relevant: string[], k = K) {
  if (relevant.length === 0) return null;
  const found = ranked.slice(0, k).filter((r) => relevant.includes(r)).length;
  return found / Math.min(relevant.length, k);
}

/** 1 / rank of the first relevant posting; 0 when none is returned. */
export function reciprocalRank(ranked: string[], relevant: string[]) {
  if (relevant.length === 0) return null;
  const i = ranked.findIndex((r) => relevant.includes(r));
  return i === -1 ? 0 : 1 / (i + 1);
}

export type QueryScore = {
  id: string;
  type: QueryType;
  ranked: string[];
  recall: number | null;
  rr: number | null;
  /** For "none" queries: how many postings were returned when none fit. */
  falseHits: number | null;
};

export function scoreQuery(q: LabelledQuery, ranked: string[]): QueryScore {
  return {
    id: q.id,
    type: q.type,
    ranked,
    recall: recallAtK(ranked, q.relevant),
    rr: reciprocalRank(ranked, q.relevant),
    falseHits: q.type === "none" ? ranked.length : null,
  };
}

export type Summary = {
  queries: number;
  recall: number;
  mrr: number;
  /** Share of "none" queries answered with no result. */
  noneEmpty: number | null;
  byType: Partial<Record<QueryType, { recall: number; mrr: number }>>;
};

const mean = (xs: number[]) =>
  xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;

export function summarize(scores: QueryScore[]): Summary {
  const answerable = scores.filter((s) => s.recall !== null);
  const none = scores.filter((s) => s.falseHits !== null);
  const byType: Summary["byType"] = {};
  for (const type of ["exact", "meaning", "question"] as const) {
    const of = answerable.filter((s) => s.type === type);
    if (of.length) {
      byType[type] = {
        recall: mean(of.map((s) => s.recall!)),
        mrr: mean(of.map((s) => s.rr!)),
      };
    }
  }
  return {
    queries: scores.length,
    recall: mean(answerable.map((s) => s.recall!)),
    mrr: mean(answerable.map((s) => s.rr!)),
    noneEmpty: none.length
      ? none.filter((s) => s.falseHits === 0).length / none.length
      : null,
    byType,
  };
}
