import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

/** What the agent should do with a posting: the web app's flow, with the user deciding. */
export function fitCheckInstructions(posting: string) {
  return `Check how well my CV fits this job posting, using the Fortunately tools.

1. Run check_fit with the posting below.
2. Tell me in a few lines whether it is worth applying: how many must-haves my CV meets, which must-haves are missing and anything about location, work mode or relocation I should know.
3. For every met or partly met must-have, quote the CV lines that back it with their numbers, e.g. "line 12: Built a design system in React". Use only lines the tool returned or that are in fortunately://cv; never write evidence of your own. If a verdict looks wrong, say so, but do not change it.
4. Ask me whether to mark it applied or skipped, and run set_status only after I answer.

Posting:
"""
${posting.trim()}
"""`;
}

export function registerPrompts(server: McpServer) {
  server.registerPrompt(
    "fit-check",
    {
      title: "Check fit",
      description:
        "Check a job posting against your CV: must-haves met and missing, each backed by your CV's lines, then decide whether to apply.",
      argsSchema: {
        posting: z
          .string()
          .describe("The full job posting text, as copied from the job board."),
      },
    },
    ({ posting }) => ({
      messages: [
        {
          role: "user",
          content: { type: "text", text: fitCheckInstructions(posting) },
        },
      ],
    }),
  );
}
