import { createTextStreamResponse, toTextStream } from "ai";
import { z } from "zod";
import { getEmbedder } from "@/lib/ai/embedding";
import {
  ANALYSIS_ID_HEADER,
  ExtractRequest,
  KEY_HEADER,
} from "@/lib/api/extract-contract";
import { modelFromRequest } from "@/lib/api/model-access";
import { getOrCreateWorkspaceId } from "@/lib/persistence/workspace";
import { startExtraction } from "@/lib/services/analyze";

export const maxDuration = 60;

export async function POST(req: Request) {
  const parsed = ExtractRequest.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return Response.json(
      {
        error: "invalid_input",
        issues: z.flattenError(parsed.error).fieldErrors,
      },
      { status: 400 },
    );
  }
  const { posting, provider, modelId, thinking } = parsed.data;

  const access = await modelFromRequest(req, {
    provider,
    modelId,
    thinking,
  });
  if (!access.ok) return access.response;

  const { analysisId, result } = await startExtraction({
    model: access.model,
    posting,
    provider,
    modelId,
    disableThinking: access.disableThinking,
    abortSignal: req.signal,
    resolveWorkspaceId: getOrCreateWorkspaceId,
    embedder: getEmbedder({
      provider,
      apiKey: req.headers.get(KEY_HEADER)?.trim(),
    }),
  });

  return createTextStreamResponse({
    headers: analysisId ? { [ANALYSIS_ID_HEADER]: analysisId } : undefined,
    stream: toTextStream({ stream: result.stream }),
  });
}
