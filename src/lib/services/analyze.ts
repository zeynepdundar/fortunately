import type { LanguageModel } from "ai";
import type { Embedder } from "@/lib/ai/embedding";
import { EXTRACTION_PROMPT_VERSION, streamExtraction } from "@/lib/ai/extract";
import { cleanExtraction } from "@/lib/extraction";
import {
  failAnalysis,
  finishAnalysis,
  startAnalysis,
} from "@/lib/persistence/analyses";
import type { Extraction } from "@/lib/schemas";
import { indexAnalysis } from "./index-posting";

export type ExtractionInput = {
  model: LanguageModel;
  posting: string;
  provider: string;
  modelId: string;
  disableThinking?: boolean;
  abortSignal?: AbortSignal;
  /**
   * The workspace to save the analysis in. Saving is best effort: null, or a throw,
   * means the extraction still runs and nothing is saved.
   */
  resolveWorkspaceId: () => Promise<string | null>;
  /**
   * Embeds the saved posting for search. Null or absent (Anthropic) still indexes it,
   * for keyword search only.
   */
  embedder?: Embedder | null;
};

/**
 * Run an extraction and save it in the workspace: shared by the extract route,
 * which streams it, and the MCP server, which waits for it.
 */
export async function startExtraction(
  input: ExtractionInput,
  { onExtracted }: { onExtracted?: (extraction: Extraction) => void } = {},
) {
  const startedAt = performance.now();
  const analysisId = await openAnalysis(input);
  const elapsed = () => performance.now() - startedAt;
  // onError, onAbort and onEnd can all fire for one run: save only the first outcome.
  let settled = false;
  const settleOnce = () => {
    if (settled) return false;
    settled = true;
    return true;
  };

  const result = streamExtraction({
    model: input.model,
    posting: input.posting,
    disableThinking: input.disableThinking,
    abortSignal: input.abortSignal,
    onComplete: async ({ output, inputTokens, outputTokens }) => {
      if (!settleOnce()) return;
      const extraction = cleanExtraction(output, input.posting);
      onExtracted?.(extraction);
      if (!analysisId) return;
      await saveSafely(() =>
        finishAnalysis(analysisId, {
          ...extraction,
          latencyMs: elapsed(),
          tokensIn: inputTokens,
          tokensOut: outputTokens,
        }),
      );
      await saveSafely(async () => {
        await indexAnalysis(analysisId, input.embedder ?? null);
      });
    },
    onFailure: async () => {
      if (!settleOnce() || !analysisId) return;
      await saveSafely(() => failAnalysis(analysisId, elapsed()));
    },
  });

  return { analysisId, result };
}

/**
 * Run an extraction to the end and return it: for callers that do not stream.
 * The extraction is null when the model gave no valid output.
 */
export async function extractAndSave(input: ExtractionInput): Promise<{
  analysisId: string | null;
  extraction: Extraction | null;
}> {
  let extraction: Extraction | null = null;
  const { analysisId, result } = await startExtraction(input, {
    onExtracted: (e) => {
      extraction = e;
    },
  });
  await result.consumeStream();
  return { analysisId, extraction };
}

async function openAnalysis(input: ExtractionInput) {
  try {
    const workspaceId = await input.resolveWorkspaceId();
    if (!workspaceId) return null;
    return await startAnalysis({
      workspaceId,
      posting: input.posting,
      provider: input.provider,
      modelId: input.modelId,
      promptVersion: EXTRACTION_PROMPT_VERSION,
    });
  } catch (error) {
    console.error(
      "[extract] could not save analysis:",
      error instanceof Error ? error.message : error,
    );
    return null;
  }
}

async function saveSafely(save: () => Promise<void>) {
  try {
    await save();
  } catch (error) {
    console.error(
      "[extract] could not update analysis:",
      error instanceof Error ? error.message : error,
    );
  }
}
