import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { ApplicationStatus } from "@/lib/application-status";
import {
  searchPostings,
  type SearchResult,
} from "@/lib/services/search-postings";
import { analysisUri } from "./postings";
import { NO_DATABASE, toolError } from "./read-tools";
import type { McpContext } from "./server";

export const SEARCH_GUIDANCE = `These are passages that match the topic of the question, not answers. Read each one before you use it:
- A passage can say the opposite of what was asked ("we cannot offer relocation"). Leave such a posting out, or say that it says no.
- If no passage answers the question, say that none of the saved postings does. Do not fall back on what postings usually say.
- Quote the passage you rely on and name its posting with its uri, so the user can open the full analysis.`;

export const KEYWORD_ONLY =
  "Keyword search only: there is no embedding model for this provider (or it could not be reached), so postings that say the same thing in other words can be missed.";

/** The text the client model reads first: results, in order, then how to use them. */
export function describeResults(query: string, result: SearchResult): string {
  if (result.hits.length === 0) {
    return [
      `No saved posting matches "${query}".`,
      result.mode === "keyword" ? KEYWORD_ONLY : null,
    ]
      .filter(Boolean)
      .join("\n\n");
  }
  const hits = result.hits.map((h, i) => {
    const name = [h.title ?? "Untitled posting", h.company]
      .filter(Boolean)
      .join(" · ");
    const passages = h.chunks
      .map((c) => `   [${c.id}] ${c.text.replace(/\s*\n\s*/g, " / ")}`)
      .join("\n");
    return `${i + 1}. ${name} (${h.status}) ${analysisUri(h.analysisId)}\n${passages}`;
  });
  return [
    `Postings matching "${query}", best first:`,
    hits.join("\n\n"),
    SEARCH_GUIDANCE,
    result.mode === "keyword" ? KEYWORD_ONLY : null,
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** Search the saved postings; the client model writes the answer from the passages. */
export function registerSearchTool(
  server: McpServer,
  { config, embedder }: McpContext,
) {
  const workspaceId = config.workspaceId;

  server.registerTool(
    "search_postings",
    {
      title: "Search postings",
      description: `Search the user's saved job postings by meaning and by keyword, for questions across postings: "which jobs offer relocation?", "where can I use Vue?", "any roles with Kafka?".
Returns the best-matching passages of each posting (requirements and paragraphs of the posting text), best first, with the posting's uri.
The passages match the topic, not necessarily the answer: read them before answering. For how well the user's CV fits one posting, use check_fit or the posting's uri instead.`,
      inputSchema: {
        query: z
          .string()
          .trim()
          .min(1)
          .max(500)
          .describe("The question or topic, in the user's words."),
        status: z
          .array(ApplicationStatus)
          .optional()
          .describe("Only postings with one of these statuses."),
        country: z
          .string()
          .length(2)
          .optional()
          .describe("ISO 3166-1 alpha-2 code, e.g. DE."),
        limit: z.number().int().min(1).max(10).default(5),
      },
      annotations: {
        readOnlyHint: true,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ query, status, country, limit }) => {
      if (!workspaceId) return toolError(NO_DATABASE);
      const result = await searchPostings({
        workspaceId,
        query,
        embedder,
        filters: { status, country },
        limit,
      });
      return {
        content: [
          { type: "text", text: describeResults(query, result) },
          {
            type: "text",
            text: JSON.stringify(
              {
                mode: result.mode,
                postings: result.hits.map((h) => ({
                  uri: analysisUri(h.analysisId),
                  analysisId: h.analysisId,
                  title: h.title,
                  company: h.company,
                  country: h.country,
                  status: h.status,
                  passages: h.chunks.map((c) => ({
                    id: c.id,
                    kind: c.kind,
                    text: c.text,
                    foundBy: c.foundBy,
                  })),
                })),
              },
              null,
              2,
            ),
          },
        ],
      };
    },
  );
}
