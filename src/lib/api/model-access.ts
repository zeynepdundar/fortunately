import type { LanguageModel } from "ai";
import { supportsThinkingToggle } from "@/lib/ai/models";
import { checkOllama, getModel, isOllamaEnabled } from "@/lib/ai/provider";
import { needsApiKey, type ProviderId } from "@/lib/ai/provider-id";
import { KEY_HEADER } from "./extract-contract";

type Access =
  | { ok: true; model: LanguageModel; disableThinking: boolean }
  | { ok: false; response: Response };

const refuse = (status: number, error: string, message: string): Access => ({
  ok: false,
  response: Response.json({ error, message }, { status }),
});

/** Shared by the AI routes: provider checks, BYOK key from the header, thinking switch. */
export async function modelFromRequest(
  req: Request,
  {
    provider,
    modelId,
    thinking,
  }: { provider: ProviderId; modelId: string; thinking: boolean },
): Promise<Access> {
  if (provider === "ollama") {
    if (!isOllamaEnabled()) {
      return refuse(
        400,
        "provider_disabled",
        "This hosted version can't reach Ollama on your computer. Choose Anthropic or OpenAI in Settings, or run Fortunately on your machine with Docker.",
      );
    }
    switch (await checkOllama(modelId)) {
      case "unreachable":
        return refuse(
          503,
          "ollama_unreachable",
          "Can't reach Ollama. Open the Ollama app (or run `ollama serve`) and try again.",
        );
      case "model_missing":
        return refuse(
          400,
          "ollama_model_missing",
          `Ollama doesn't have ${modelId} yet. Run \`ollama pull ${modelId}\` in a terminal, then try again.`,
        );
    }
  }
  const apiKey = req.headers.get(KEY_HEADER)?.trim();
  if (needsApiKey(provider) && !apiKey) {
    return refuse(401, "missing_key", "Add your API key in Settings.");
  }
  return {
    ok: true,
    model: getModel({ provider, modelId, apiKey }),
    disableThinking: supportsThinkingToggle(provider, modelId) && !thinking,
  };
}
