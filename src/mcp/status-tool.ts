import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  ApplicationStatus,
  STATUS_LABEL,
  statusGroup,
  type StatusGroup,
} from "@/lib/application-status";
import { getAnalysis } from "@/lib/persistence/analyses";
import { setPostingStatus } from "@/lib/persistence/postings";
import { NOT_MATCHABLE } from "./analyze-tools";
import { analysisUri } from "./postings";
import { json, NO_DATABASE, toolError } from "./read-tools";
import type { McpContext } from "./server";

const SECTION_LABEL: Record<StatusGroup, string> = {
  to_decide: "New postings",
  in_progress: "In progress",
  closed: "Closed",
};

/** Change where the user stands with a posting, as the web app's status menu does. */
export function registerStatusTool(server: McpServer, { config }: McpContext) {
  const workspaceId = config.workspaceId;

  server.registerTool(
    "set_status",
    {
      title: "Set application status",
      description: `Record where the user stands with a posting: new (no decision yet), applied, interview, offer, rejected or skipped. The web app's Job postings page moves it to the matching section.
Only set a status the user has asked for or confirmed; never decide for them.`,
      inputSchema: {
        analysisId: z
          .uuid()
          .describe("From list_postings, extract_requirements or check_fit."),
        status: ApplicationStatus,
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ analysisId, status }) => {
      if (!workspaceId) return toolError(NO_DATABASE);
      const analysis = await getAnalysis(analysisId, workspaceId);
      if (!analysis) return toolError(NOT_MATCHABLE.not_found);
      const saved = await setPostingStatus(
        workspaceId,
        analysis.postingId,
        status,
      );
      if (!saved) return toolError(NOT_MATCHABLE.not_found);

      const name = [
        analysis.jobTitle ?? analysis.postingTitle ?? "Untitled posting",
        analysis.company,
      ]
        .filter(Boolean)
        .join(" · ");
      const section = SECTION_LABEL[statusGroup(status)];
      return {
        content: [
          {
            type: "text",
            text: `${name}: ${STATUS_LABEL[analysis.postingStatus]} → ${STATUS_LABEL[status]}. It is under ${section} on the web app's Job postings page.`,
          },
          ...json({
            analysisId,
            postingId: analysis.postingId,
            previous: analysis.postingStatus,
            status,
            uri: analysisUri(analysisId),
          }).content,
        ],
      };
    },
  );
}
