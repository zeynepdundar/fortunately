import { createTextStreamResponse } from "ai";
import { z } from "zod";
import { isDbEnabled } from "@/db";
import { MatchRequest } from "@/lib/api/match-contract";
import { modelFromRequest } from "@/lib/api/model-access";
import { readWorkspaceId } from "@/lib/persistence/workspace";
import { startMatching } from "@/lib/services/match";

export const maxDuration = 60;

const fail = (status: number, error: string, message: string) =>
  Response.json({ error, message }, { status });

export async function POST(req: Request) {
  const parsed = MatchRequest.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return Response.json(
      {
        error: "invalid_input",
        issues: z.flattenError(parsed.error).fieldErrors,
      },
      { status: 400 },
    );
  }
  const { analysisId, provider, modelId, thinking } = parsed.data;

  if (!isDbEnabled()) {
    return fail(
      400,
      "db_required",
      "Matching needs a database (DATABASE_URL) for your profile CV.",
    );
  }

  const access = await modelFromRequest(req, {
    provider,
    modelId,
    thinking,
  });
  if (!access.ok) return access.response;

  const workspaceId = await readWorkspaceId();
  if (!workspaceId) return fail(404, "not_found", "Analysis not found.");

  const started = await startMatching({
    model: access.model,
    analysisId,
    workspaceId,
    disableThinking: access.disableThinking,
    abortSignal: req.signal,
  });
  switch (started.status) {
    case "not_found":
      return fail(404, "not_found", "Analysis not found.");
    case "running":
      return fail(
        409,
        "still_running",
        "The extraction is still being saved. Try again.",
      );
    case "no_requirements":
      return fail(
        409,
        "no_requirements",
        "This analysis has no requirements to match.",
      );
    case "no_cv":
      return fail(
        409,
        "no_cv",
        "Add your CV in Profile to match requirements.",
      );
  }

  return createTextStreamResponse({ stream: started.stream });
}
