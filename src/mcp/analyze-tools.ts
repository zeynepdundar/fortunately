import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { ExtractRequest } from "@/lib/api/extract-contract";
import type { CheckedMatch, Extraction } from "@/lib/schemas";
import { extractAndSave } from "@/lib/services/analyze";
import { matchAndSave, type NotMatchable } from "@/lib/services/match";
import { analysisUri, loadAnalysis } from "./postings";
import { NO_DATABASE, toolError } from "./read-tools";
import type { McpContext } from "./server";

/** What a tool callback gets besides its arguments: the parts used here. */
type Extra = {
  signal: AbortSignal;
  _meta?: { progressToken?: string | number };
  sendNotification: (notification: {
    method: "notifications/progress";
    params: {
      progressToken: string | number;
      progress: number;
      total?: number;
      message?: string;
    };
  }) => Promise<void>;
};

export const NOT_MATCHABLE: Record<NotMatchable["status"], string> = {
  not_found:
    "No analysis with that id in this workspace. Use list_postings to find one, or extract_requirements to analyse a new posting.",
  running: "This posting is still being analysed. Try again in a moment.",
  no_requirements:
    "This analysis has no requirements to match, or it failed. Run extract_requirements on the posting again.",
  no_cv:
    "No CV yet. Add one in the web app's Profile page, then run match_cv again.",
};

export const NO_EXTRACTION =
  "The model gave no valid output for this posting. Try again, or use a larger model (FORTUNATELY_MODEL).";

const POSTING = ExtractRequest.shape.posting.describe(
  "The full job posting text, as copied from the job board.",
);
const ANALYSIS_ID = z
  .uuid()
  .describe("From extract_requirements or list_postings.");

/** A short summary for people, then the data for agents. */
const result = (summary: string, data: unknown): CallToolResult => ({
  content: [
    { type: "text", text: summary },
    { type: "text", text: JSON.stringify(data, null, 2) },
  ],
});

/** Report a step to clients that asked for progress; long local models need it. */
async function progress(extra: Extra, step: number, message: string) {
  const token = extra._meta?.progressToken;
  if (token === undefined) return;
  await extra
    .sendNotification({
      method: "notifications/progress",
      params: { progressToken: token, progress: step, total: 2, message },
    })
    .catch(() => {});
}

const jobName = (facts: Pick<Extraction["facts"], "title" | "company">) =>
  [facts.title ?? "Untitled posting", facts.company]
    .filter(Boolean)
    .join(" · ");

/** The list a requirement sits in already says whether it is a must. */
const withoutKind = (r: Extraction["requirements"][number]) => {
  const { kind, ...rest } = r;
  void kind;
  return rest;
};

function describeExtraction(analysisId: string | null, e: Extraction) {
  const must = e.requirements.filter((r) => r.kind === "must");
  const nice = e.requirements.filter((r) => r.kind === "nice");
  const where = [e.facts.city, e.facts.country, e.facts.workMode]
    .filter(Boolean)
    .join(", ");
  const summary = [
    `${jobName(e.facts)}${where ? ` (${where})` : ""}: ${must.length} must-haves, ${nice.length} nice-to-haves.`,
    analysisId
      ? `Saved as ${analysisUri(analysisId)}; it is on the web app's Job postings page. Run match_cv with this analysisId to check it against the CV.`
      : "Not saved: there is no database here.",
  ].join("\n");
  return result(summary, {
    analysisId,
    uri: analysisId ? analysisUri(analysisId) : null,
    facts: e.facts,
    mustHave: must.map(withoutKind),
    niceToHave: nice.map(withoutKind),
  });
}

type Analysis = NonNullable<Awaited<ReturnType<typeof loadAnalysis>>>;

/** The requirements with this run's verdicts and only the CV lines that back them. */
function describeMatches(analysis: Analysis, matches: CheckedMatch[]) {
  const byIndex = new Map(matches.map((m) => [m.requirementIndex, m]));
  const requirements = analysis.requirements.map((r, i) => {
    const m = byIndex.get(i);
    return {
      text: r.text,
      kind: r.kind,
      verdict: m?.verdict ?? "missing",
      evidence: m?.evidence ?? [],
      rationale: m?.rationale ?? "",
      ...(m && !m.verified && { note: "Cited a CV line that does not exist." }),
      ...(m?.downgradedFrom && { downgradedFrom: m.downgradedFrom }),
    };
  });

  const count = (kind: "must" | "nice") => {
    const of = requirements.filter((r) => r.kind === kind);
    const n = (v: string) => of.filter((r) => r.verdict === v).length;
    return {
      met: n("met"),
      partial: n("partial"),
      missing: n("missing"),
      total: of.length,
    };
  };
  const must = count("must");
  const nice = count("nice");
  const missing = requirements
    .filter((r) => r.kind === "must" && r.verdict === "missing")
    .map((r) => r.text);

  const tally = (b: typeof must, label: string) =>
    `${b.met} of ${b.total} ${label} met` +
    (b.partial ? `, ${b.partial} partly` : "");
  const summary = [
    `${jobName(analysis)}: ${tally(must, "must-haves")}; ${tally(nice, "nice-to-haves")}.`,
    missing.length > 0
      ? `Missing must-haves: ${missing.join("; ")}.`
      : must.total > 0
        ? "No must-have is missing."
        : null,
    `Every verdict cites numbered CV lines (fortunately://cv). Details: ${analysisUri(analysis.analysisId)}.`,
  ]
    .filter(Boolean)
    .join("\n");

  return result(summary, {
    analysisId: analysis.analysisId,
    uri: analysisUri(analysis.analysisId),
    title: analysis.title,
    company: analysis.company,
    mustHaves: must,
    niceToHaves: nice,
    requirements,
  });
}

/** Tools that run the model and save what it finds, as the web app does. */
export function registerAnalyzeTools(
  server: McpServer,
  { config, model, embedder }: McpContext,
) {
  const workspaceId = config.workspaceId;
  const extract = (posting: string, signal: AbortSignal) =>
    extractAndSave({
      model,
      posting,
      provider: config.provider,
      modelId: config.modelId,
      disableThinking: config.disableThinking,
      abortSignal: signal,
      resolveWorkspaceId: async () => workspaceId,
      embedder,
    });

  async function match(analysisId: string, ws: string, signal: AbortSignal) {
    const matched = await matchAndSave({
      model,
      analysisId,
      workspaceId: ws,
      disableThinking: config.disableThinking,
      abortSignal: signal,
    });
    if (matched.status !== "ready")
      return toolError(NOT_MATCHABLE[matched.status]);
    const analysis = await loadAnalysis(analysisId, ws);
    if (!analysis) return toolError(NOT_MATCHABLE.not_found);
    return describeMatches(analysis, matched.matches);
  }

  server.registerTool(
    "extract_requirements",
    {
      title: "Extract requirements",
      description: `Read a job posting and pull out its facts (title, company, location, work mode, relocation) and its must-have and nice-to-have requirements.
The analysis is saved in the user's workspace and appears on the web app's Job postings page. It does not look at the CV: use match_cv next, or check_fit to do both.`,
      inputSchema: { posting: POSTING },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async ({ posting }, extra) => {
      const { analysisId, extraction } = await extract(posting, extra.signal);
      if (!extraction) return toolError(NO_EXTRACTION);
      return describeExtraction(analysisId, extraction);
    },
  );

  server.registerTool(
    "match_cv",
    {
      title: "Match CV",
      description: `Check a saved posting's requirements against the user's CV. Each requirement gets a verdict (met, partial, missing), a short rationale and the numbered CV lines that prove it.
Lines the model cites are checked against the CV: a citation of a line that does not exist turns the verdict into missing. Running it again replaces the previous verdicts.`,
      inputSchema: { analysisId: ANALYSIS_ID },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ analysisId }, extra) => {
      if (!workspaceId) return toolError(NO_DATABASE);
      return match(analysisId, workspaceId, extra.signal);
    },
  );

  server.registerTool(
    "check_fit",
    {
      title: "Check fit",
      description: `Analyse a job posting and match it against the user's CV in one step: extract_requirements, then match_cv.
Returns how many must-haves and nice-to-haves the CV meets, the missing must-haves and, for each requirement, the CV lines that back the verdict. The posting is saved to the web app's Job postings page.`,
      inputSchema: { posting: POSTING },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async ({ posting }, extra) => {
      if (!workspaceId) return toolError(NO_DATABASE);
      await progress(extra, 0, "Reading the posting");
      const { analysisId, extraction } = await extract(posting, extra.signal);
      if (!extraction) return toolError(NO_EXTRACTION);
      if (!analysisId) {
        return toolError(
          "The posting was read but could not be saved, so it cannot be matched. Check the database connection.",
        );
      }
      await progress(extra, 1, "Matching against your CV");
      const matched = await match(analysisId, workspaceId, extra.signal);
      await progress(extra, 2, "Done");
      return matched;
    },
  );
}
