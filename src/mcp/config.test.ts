import { describe, expect, it } from "vitest";
import { readMcpConfig } from "./config";

const WS = "3f2b8c1e-5a4d-4e6f-9a1b-2c3d4e5f6a7b";

describe("readMcpConfig", () => {
  it("defaults to local Ollama with qwen3 and thinking off", () => {
    expect(
      readMcpConfig({ FORTUNATELY_WORKSPACE_ID: WS }, { dbEnabled: true }),
    ).toEqual({
      ok: true,
      config: {
        workspaceId: WS,
        provider: "ollama",
        modelId: "qwen3:8b",
        apiKey: undefined,
        disableThinking: true,
      },
    });
  });

  it("needs a workspace id when there is a database", () => {
    const result = readMcpConfig({}, { dbEnabled: true });
    expect(result.ok).toBe(false);
    expect(!result.ok && result.problems[0]).toMatch(
      /FORTUNATELY_WORKSPACE_ID/,
    );
  });

  it("runs without a workspace when there is no database", () => {
    const result = readMcpConfig(
      { FORTUNATELY_WORKSPACE_ID: WS },
      { dbEnabled: false },
    );
    expect(result.ok && result.config.workspaceId).toBeNull();
  });

  it("lists every problem at once, saying what to set", () => {
    const result = readMcpConfig(
      { FORTUNATELY_PROVIDER: "openai" },
      { dbEnabled: true },
    );
    expect(!result.ok && result.problems).toEqual([
      "Set FORTUNATELY_MODEL to the openai model to use.",
      "Set OPENAI_API_KEY to use openai.",
      expect.stringMatching(/FORTUNATELY_WORKSPACE_ID/),
    ]);
  });

  it("uses the provider's own key variable", () => {
    const result = readMcpConfig(
      {
        FORTUNATELY_WORKSPACE_ID: WS,
        FORTUNATELY_PROVIDER: "anthropic",
        ANTHROPIC_API_KEY: "sk-test",
      },
      { dbEnabled: true },
    );
    expect(result.ok && result.config).toMatchObject({
      modelId: "claude-haiku-5-5",
      apiKey: "sk-test",
      disableThinking: false,
    });
  });

  it("rejects a workspace id that is not a uuid", () => {
    const result = readMcpConfig(
      { FORTUNATELY_WORKSPACE_ID: "my-workspace" },
      { dbEnabled: true },
    );
    expect(result.ok).toBe(false);
  });

  it("treats empty variables as unset", () => {
    const result = readMcpConfig(
      { FORTUNATELY_WORKSPACE_ID: WS, FORTUNATELY_MODEL: "" },
      { dbEnabled: true },
    );
    expect(result.ok && result.config.modelId).toBe("qwen3:8b");
  });
});
