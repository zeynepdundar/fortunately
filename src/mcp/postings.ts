import { DEFAULT_CRITERIA } from "@/lib/criteria/config";
import {
  buildPostingList,
  toEngineProfile,
  type ListedPosting,
} from "@/lib/criteria/postings-list";
import { formatForPrompt } from "@/lib/cv";
import { buildInsights } from "@/lib/insights";
import { getAnalysis } from "@/lib/persistence/analyses";
import { listLatestAnalyses } from "@/lib/persistence/postings";
import {
  getActiveCvLines,
  getCriteria,
  getProfile,
} from "@/lib/persistence/profile";

/** Where a posting sits on the web app's Job postings page. */
export const SECTIONS = [
  "shown",
  "below_threshold",
  "filtered_out",
  "in_progress",
  "closed",
] as const;
export type Section = (typeof SECTIONS)[number];

export const analysisUri = (analysisId: string) =>
  `fortunately://analyses/${analysisId}`;

/** One posting as an agent needs it: facts, must-haves met and why it ranks where it does. */
export function summarizePosting(p: ListedPosting, section: Section) {
  const a = p.analysis;
  const { must, nice } = p.evaluation.match;
  return {
    postingId: a.postingId,
    analysisId: a.analysisId,
    title: a.title,
    company: a.company,
    city: a.city,
    country: a.country,
    workMode: a.workMode,
    relocation: a.relocation,
    status: a.status,
    section,
    /** False until the posting is matched against the CV (match_cv). */
    matched: p.evaluation.match.matched,
    mustHaves: must,
    niceToHaves: nice,
    /** Why it is below threshold or filtered out, in the web app's words. */
    notes: [
      ...p.evaluation.belowThreshold,
      ...p.evaluation.preferences
        .filter((pref) => !pref.hidden && pref.status !== "match")
        .map((pref) => pref.label),
    ],
    analyzedAt: a.createdAt.toISOString(),
    uri: analysisUri(a.analysisId),
  };
}
export type PostingSummary = ReturnType<typeof summarizePosting>;

/** The workspace's postings in the web app's order: to decide by rank, then the rest. */
export async function loadPostings(
  workspaceId: string,
): Promise<PostingSummary[]> {
  const [analyses, profile, criteria] = await Promise.all([
    listLatestAnalyses(workspaceId),
    getProfile(workspaceId),
    getCriteria(workspaceId),
  ]);
  const list = buildPostingList(
    analyses,
    toEngineProfile(profile),
    criteria?.config ?? DEFAULT_CRITERIA,
  );
  return [
    ...list.shown.map((p) => summarizePosting(p, "shown")),
    ...list.belowThreshold.map((p) => summarizePosting(p, "below_threshold")),
    ...list.filteredOut.map((p) => summarizePosting(p, "filtered_out")),
    ...list.inProgress.map((p) => summarizePosting(p, "in_progress")),
    ...list.closed.map((p) => summarizePosting(p, "closed")),
  ];
}

/** Section names an agent may pass: one section, or a Job postings page heading. */
export function inSection(
  section: Section,
  wanted: Section | "to_decide" | "all",
) {
  if (wanted === "all") return true;
  if (wanted === "to_decide") {
    return (
      section === "shown" ||
      section === "below_threshold" ||
      section === "filtered_out"
    );
  }
  return section === wanted;
}

export async function loadInsights(workspaceId: string) {
  const [analyses, profile] = await Promise.all([
    listLatestAnalyses(workspaceId),
    getProfile(workspaceId),
  ]);
  return buildInsights(analyses, {
    targetCountries: profile?.targetCountries ?? [],
  });
}

/** The active CV as numbered lines, "N| text": the numbers evidence refers to. */
export async function loadCvText(workspaceId: string): Promise<string | null> {
  const lines = await getActiveCvLines(workspaceId);
  return lines ? formatForPrompt(lines) : null;
}

/** One analysis with its posting text and every requirement's verdict and CV evidence. */
export async function loadAnalysis(analysisId: string, workspaceId: string) {
  const a = await getAnalysis(analysisId, workspaceId);
  if (!a) return null;
  return {
    postingId: a.postingId,
    analysisId: a.id,
    analysis: a.status,
    status: a.postingStatus,
    title: a.jobTitle ?? a.postingTitle,
    company: a.company,
    city: a.city,
    country: a.country,
    workMode: a.workMode,
    relocation: a.relocation,
    analyzedAt: a.createdAt.toISOString(),
    model: a.model,
    requirements: a.requirements.map((r, i) => {
      const m = a.matches[i];
      return {
        ...r,
        verdict: m?.verdict ?? null,
        evidence: m?.evidence ?? [],
        rationale: m?.rationale ?? null,
        ...(m &&
          !m.verified && { note: "Cited a CV line that does not exist." }),
        ...(m?.downgradedFrom && { downgradedFrom: m.downgradedFrom }),
      };
    }),
    posting: a.postingText,
  };
}
