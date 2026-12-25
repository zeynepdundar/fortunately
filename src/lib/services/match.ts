import type { LanguageModel } from "ai";
import { createCheckedMatchStream } from "@/lib/ai/checked-match-stream";
import { streamMatches } from "@/lib/ai/match";
import { saveMatches, waitForMatchContext } from "@/lib/persistence/matches";
import type { CheckedMatch } from "@/lib/schemas";

export type MatchingInput = {
  model: LanguageModel;
  analysisId: string;
  workspaceId: string;
  disableThinking?: boolean;
  abortSignal?: AbortSignal;
  /** ISO date used to resolve "present" in CV dates; defaults to today. */
  today?: string;
};

/** Why an analysis cannot be matched yet. */
export type NotMatchable = {
  status: "not_found" | "running" | "no_requirements" | "no_cv";
};

/**
 * Match one of the workspace's analyses against its profile CV and save the checked
 * matches: shared by the match route, which streams them, and the MCP server, which
 * waits for them. Every match is verified against the CV before it is emitted.
 */
export async function startMatching(
  input: MatchingInput,
  { onChecked }: { onChecked?: (matches: CheckedMatch[]) => void } = {},
): Promise<NotMatchable | { status: "ready"; stream: ReadableStream<string> }> {
  const context = await waitForMatchContext(
    input.analysisId,
    input.workspaceId,
  );
  if (context.status !== "ready") return { status: context.status };

  const result = streamMatches({
    model: input.model,
    requirements: context.requirements,
    cvLines: context.cv.lines,
    today: input.today ?? new Date().toISOString().slice(0, 10),
    disableThinking: input.disableThinking,
    abortSignal: input.abortSignal,
  });

  const stream = createCheckedMatchStream({
    source: result,
    requirementCount: context.requirements.length,
    lines: context.cv.lines,
    skills: context.requirements.map((r) => r.skills),
    onComplete: async (checked) => {
      onChecked?.(checked);
      try {
        await saveMatches(
          input.analysisId,
          context.cv.id,
          context.requirementIds,
          checked,
        );
      } catch (error) {
        console.error(
          "[match] could not save:",
          error instanceof Error ? error.message : error,
        );
      }
    },
  });

  return { status: "ready", stream };
}

/** Run a match to the end and return the checked matches: for callers that do not stream. */
export async function matchAndSave(
  input: MatchingInput,
): Promise<NotMatchable | { status: "ready"; matches: CheckedMatch[] }> {
  let matches: CheckedMatch[] = [];
  const started = await startMatching(input, {
    onChecked: (checked) => {
      matches = checked;
    },
  });
  if (started.status !== "ready") return started;

  // Drain the stream: matches are checked and saved as it is read.
  const reader = started.stream.getReader();
  while (!(await reader.read()).done);
  return { status: "ready", matches };
}
