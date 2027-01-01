import { statusGroup, type ApplicationStatus } from "@/lib/application-status";
import type { CheckedMatch, PostingFacts, Requirement } from "@/lib/schemas";
import type { CriteriaConfig } from "./config";
import {
  compareEvaluations,
  evaluatePosting,
  type Evaluation,
  type PostingInput,
  type Profile,
} from "./engine";

/** One saved analysis as the postings list needs it (the latest one per posting). */
export type ListedAnalysis = {
  analysisId: string;
  postingId: string;
  status: ApplicationStatus;
  statusChangedAt: Date | null;
  title: string;
  company: string | null;
  city: string | null;
  country: string | null;
  workMode: PostingFacts["workMode"];
  relocation: PostingFacts["relocation"];
  createdAt: Date;
  requirements: (PostingInput["requirements"][number] &
    Pick<Requirement, "category" | "skills" | "anyOf">)[];
  matches: (Pick<CheckedMatch, "verdict"> | undefined)[];
};

export type ListedPosting = {
  analysis: ListedAnalysis;
  evaluation: Evaluation;
  verdicts: { met: number; partial: number; missing: number; matched: boolean };
};

/**
 * New postings (status New) is split by the criteria engine into shown, below threshold and
 * filtered out. In progress and Closed keep every posting, newest status change first.
 */
export type PostingList = {
  shown: ListedPosting[];
  belowThreshold: ListedPosting[];
  filteredOut: ListedPosting[];
  /** Number of postings still to decide (shown + below threshold + filtered out). */
  toDecide: number;
  inProgress: ListedPosting[];
  closed: ListedPosting[];
};

const lastChange = (p: ListedPosting) =>
  (p.analysis.statusChangedAt ?? p.analysis.createdAt).getTime();

/** Evaluate every posting with the criteria engine and split it into the three sections. */
export function buildPostingList(
  analyses: ListedAnalysis[],
  profile: Profile,
  config: CriteriaConfig,
): PostingList {
  const listed = analyses
    .map((analysis): ListedPosting => {
      const verdicts = { met: 0, partial: 0, missing: 0, matched: false };
      for (const m of analysis.matches) {
        if (!m) continue;
        verdicts[m.verdict]++;
        verdicts.matched = true;
      }
      return {
        analysis,
        verdicts,
        evaluation: evaluatePosting(
          {
            facts: {
              country: analysis.country,
              relocation: analysis.relocation,
              workMode: analysis.workMode,
            },
            requirements: analysis.requirements,
            matches: analysis.matches,
          },
          profile,
          config,
        ),
      };
    })
    .sort(
      (a, b) =>
        compareEvaluations(a.evaluation, b.evaluation) ||
        b.analysis.createdAt.getTime() - a.analysis.createdAt.getTime(),
    );

  const group = (p: ListedPosting) => statusGroup(p.analysis.status);
  const undecided = listed.filter((p) => group(p) === "to_decide");
  const byLastChange = (a: ListedPosting, b: ListedPosting) =>
    lastChange(b) - lastChange(a);

  return {
    shown: undecided.filter((p) => p.evaluation.bucket === "shown"),
    belowThreshold: undecided.filter(
      (p) => p.evaluation.bucket === "below_threshold",
    ),
    filteredOut: undecided.filter(
      (p) => p.evaluation.bucket === "filtered_out",
    ),
    toDecide: undecided.length,
    inProgress: listed
      .filter((p) => group(p) === "in_progress")
      .sort(byLastChange),
    closed: listed.filter((p) => group(p) === "closed").sort(byLastChange),
  };
}

/** How New postings are ordered: best CV match (the engine's ranking) or newest first. */
export const POSTING_SORTS = {
  match: "Best CV match",
  newest: "Newest",
} as const;
export type PostingSort = keyof typeof POSTING_SORTS;

export function parsePostingSort(value: unknown): PostingSort {
  return value === "newest" ? "newest" : "match";
}

/**
 * Reorder the New sections. "match" keeps buildPostingList's order; "newest" puts the
 * latest analysis first within each section, which stays where the engine put it.
 */
export function sortNewPostings(
  list: PostingList,
  sort: PostingSort,
): PostingList {
  if (sort === "match") return list;
  const newest = (ps: ListedPosting[]) =>
    [...ps].sort(
      (a, b) => b.analysis.createdAt.getTime() - a.analysis.createdAt.getTime(),
    );
  return {
    ...list,
    shown: newest(list.shown),
    belowThreshold: newest(list.belowThreshold),
    filteredOut: newest(list.filteredOut),
  };
}

/** Profile values the engine uses when the visitor has not filled in a profile yet. */
export const EMPTY_PROFILE: Profile = {
  yearsOfExperience: null,
  targetCountries: [],
  relocationNeeded: false,
};

/** The engine's view of a stored profile; the empty profile when there is none. */
export function toEngineProfile(
  profile: Pick<
    Profile,
    "yearsOfExperience" | "targetCountries" | "relocationNeeded"
  > | null,
): Profile {
  if (!profile) return EMPTY_PROFILE;
  return {
    yearsOfExperience: profile.yearsOfExperience,
    targetCountries: profile.targetCountries,
    relocationNeeded: profile.relocationNeeded,
  };
}
