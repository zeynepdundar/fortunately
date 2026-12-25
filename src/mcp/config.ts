import { z } from "zod";
import { DEFAULT_MODEL, supportsThinkingToggle } from "@/lib/ai/models";
import { ProviderId, needsApiKey } from "@/lib/ai/provider-id";

/** What the MCP server needs to run, read from its environment. */
export type McpConfig = {
  /** The web app's workspace to read and save in; null without a database. */
  workspaceId: string | null;
  provider: ProviderId;
  modelId: string;
  /** Never logged or returned by a tool. */
  apiKey?: string;
  disableThinking: boolean;
};

const McpEnv = z.object({
  FORTUNATELY_WORKSPACE_ID: z.uuid().optional(),
  FORTUNATELY_PROVIDER: ProviderId.default("ollama"),
  FORTUNATELY_MODEL: z.string().trim().optional(),
  FORTUNATELY_THINKING: z.enum(["on", "off"]).default("off"),
  ANTHROPIC_API_KEY: z.string().trim().optional(),
  OPENAI_API_KEY: z.string().trim().optional(),
});

const API_KEY_VAR = {
  anthropic: "ANTHROPIC_API_KEY",
  openai: "OPENAI_API_KEY",
} as const;

/**
 * Read the server's settings. Returns every problem at once, each saying what to set,
 * so a misconfigured client gets one clear message instead of a failed tool call later.
 */
export function readMcpConfig(
  env: Record<string, string | undefined>,
  { dbEnabled }: { dbEnabled: boolean },
): { ok: true; config: McpConfig } | { ok: false; problems: string[] } {
  const parsed = McpEnv.safeParse(
    Object.fromEntries(
      Object.entries(env).map(([k, v]) => [k, v === "" ? undefined : v]),
    ),
  );
  if (!parsed.success) {
    return {
      ok: false,
      problems: parsed.error.issues.map(
        (issue) => `${issue.path.join(".")}: ${issue.message}`,
      ),
    };
  }
  const e = parsed.data;
  const problems: string[] = [];

  const modelId = e.FORTUNATELY_MODEL || DEFAULT_MODEL[e.FORTUNATELY_PROVIDER];
  if (!modelId) {
    problems.push(
      `Set FORTUNATELY_MODEL to the ${e.FORTUNATELY_PROVIDER} model to use.`,
    );
  }

  let apiKey: string | undefined;
  if (e.FORTUNATELY_PROVIDER !== "ollama") {
    const name = API_KEY_VAR[e.FORTUNATELY_PROVIDER];
    apiKey = e[name];
    if (needsApiKey(e.FORTUNATELY_PROVIDER) && !apiKey) {
      problems.push(`Set ${name} to use ${e.FORTUNATELY_PROVIDER}.`);
    }
  }

  if (dbEnabled && !e.FORTUNATELY_WORKSPACE_ID) {
    problems.push(
      "Set FORTUNATELY_WORKSPACE_ID to your workspace id, so the server works with the postings and CV you see in the web app.",
    );
  }

  if (problems.length > 0) return { ok: false, problems };
  return {
    ok: true,
    config: {
      workspaceId: dbEnabled ? (e.FORTUNATELY_WORKSPACE_ID ?? null) : null,
      provider: e.FORTUNATELY_PROVIDER,
      modelId,
      apiKey,
      disableThinking:
        supportsThinkingToggle(e.FORTUNATELY_PROVIDER, modelId) &&
        e.FORTUNATELY_THINKING === "off",
    },
  };
}
