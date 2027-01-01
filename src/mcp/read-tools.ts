import {
  ResourceTemplate,
  type McpServer,
} from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import {
  analysisUri,
  inSection,
  loadAnalysis,
  loadCvText,
  loadInsights,
  loadPostings,
  SECTIONS,
} from "./postings";
import type { McpContext } from "./server";

export const NO_DATABASE =
  "Fortunately has no database here, so nothing is saved. Set DATABASE_URL and FORTUNATELY_WORKSPACE_ID to use saved postings.";

export const json = (value: unknown): CallToolResult => ({
  content: [{ type: "text", text: JSON.stringify(value, null, 2) }],
});
export const toolError = (message: string): CallToolResult => ({
  isError: true,
  content: [{ type: "text", text: message }],
});

const UUID = z.uuid();

/** Tools and resources that only read the workspace. */
export function registerReadTools(server: McpServer, { config }: McpContext) {
  const workspaceId = config.workspaceId;

  server.registerTool(
    "list_postings",
    {
      title: "List postings",
      description: `List the user's saved job postings, ranked as on the web app's Job postings page: postings still to decide by must-haves met, then in progress, then closed.
Sections: shown (passes the user's preferences), below_threshold (too many missing must-haves), filtered_out (fails a preference such as country or relocation), in_progress (applied, interview, offer), closed (rejected, skipped).
A posting with matched: false has not been checked against the CV yet; use match_cv.`,
      inputSchema: {
        section: z
          .enum(["to_decide", "all", ...SECTIONS])
          .default("to_decide")
          .describe("to_decide = shown, below_threshold and filtered_out."),
        country: z
          .string()
          .length(2)
          .optional()
          .describe("ISO 3166-1 alpha-2 code, e.g. DE."),
        limit: z.number().int().min(1).max(100).default(20),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ section, country, limit }) => {
      if (!workspaceId) return toolError(NO_DATABASE);
      const all = await loadPostings(workspaceId);
      const wanted = all.filter(
        (p) =>
          inSection(p.section, section) &&
          (!country || p.country === country.toUpperCase()),
      );
      return json({
        total: wanted.length,
        postings: wanted.slice(0, limit),
      });
    },
  );

  server.registerTool(
    "get_insights",
    {
      title: "Get insights",
      description: `What the user's postings have in common, as on the web app's Insights page: the must-have skills the CV misses most, where the jobs are, how many offer relocation, application statuses and, after enough rejections, the gaps that rejected postings share.
Skipped postings count only in the status totals.`,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async () => {
      if (!workspaceId) return toolError(NO_DATABASE);
      return json(await loadInsights(workspaceId));
    },
  );

  server.registerResource(
    "cv",
    "fortunately://cv",
    {
      title: "Your CV",
      description:
        "The CV used for matching, as numbered lines. Evidence in matches refers to these numbers.",
      mimeType: "text/plain",
    },
    async (uri) => {
      const text = workspaceId ? await loadCvText(workspaceId) : null;
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: "text/plain",
            text: workspaceId
              ? (text ?? "No CV yet. Add one in the web app's Profile page.")
              : NO_DATABASE,
          },
        ],
      };
    },
  );

  server.registerResource(
    "analysis",
    new ResourceTemplate("fortunately://analyses/{analysisId}", {
      list: async () => ({
        resources: workspaceId
          ? (await loadPostings(workspaceId)).map((p) => ({
              uri: p.uri,
              name: [p.title, p.company].filter(Boolean).join(" · "),
              mimeType: "application/json",
            }))
          : [],
      }),
    }),
    {
      title: "Posting analysis",
      description:
        "One analysed posting: its facts, its text and every requirement with its verdict and the CV lines that prove it.",
      mimeType: "application/json",
    },
    async (uri, { analysisId }) => {
      const id = String(analysisId);
      const found =
        workspaceId && UUID.safeParse(id).success
          ? await loadAnalysis(id, workspaceId)
          : null;
      if (!found) throw new Error(`No analysis at ${analysisUri(id)}.`);
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: "application/json",
            text: JSON.stringify(found, null, 2),
          },
        ],
      };
    },
  );
}
