/**
 * The real `pnpm mcp` entry point as a child process: it must speak clean JSON-RPC on
 * stdout, and refuse to start with settings it cannot use.
 */
import { spawnSync } from "node:child_process";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { describe, expect, it, vi } from "vitest";

// Only for the NO_DATABASE text: the server itself runs in the child process.
vi.mock("server-only", () => ({}));
const { NO_DATABASE } = await import("./read-tools");

const TSX = "node_modules/.bin/tsx";
const ARGS = ["--conditions=react-server", "src/mcp/stdio.ts"];

/** Only what the test sets: no DATABASE_URL or keys leak in from the shell. */
const env = (vars: Record<string, string> = {}) => ({
  NODE_ENV: "test" as const,
  PATH: process.env.PATH ?? "",
  HOME: process.env.HOME ?? "",
  // Nothing listens here, so the Ollama check fails fast with a warning.
  OLLAMA_BASE_URL: "http://127.0.0.1:9/v1",
  ...vars,
});

function start(vars: Record<string, string> = {}) {
  return spawnSync(TSX, ARGS, {
    env: env(vars),
    encoding: "utf8",
    timeout: 20_000,
    input: "",
  });
}

describe("stdio server", () => {
  it("serves tools, resources and prompts over clean stdout", async () => {
    const transport = new StdioClientTransport({
      command: TSX,
      args: ARGS,
      env: env(),
      stderr: "pipe",
    });
    let stderr = "";
    transport.stderr?.on("data", (chunk) => (stderr += String(chunk)));
    const client = new Client({ name: "test", version: "0" });
    await client.connect(transport);

    try {
      expect(client.getServerVersion()?.name).toBe("fortunately");
      const { tools } = await client.listTools();
      expect(tools.map((t) => t.name).sort()).toEqual([
        "check_fit",
        "extract_requirements",
        "get_insights",
        "list_postings",
        "match_cv",
        "search_postings",
        "set_status",
      ]);
      const { prompts } = await client.listPrompts();
      expect(prompts.map((p) => p.name)).toEqual(["fit-check"]);

      const insights = await client.callTool({ name: "get_insights" });
      expect(insights.isError).toBe(true);
      expect((insights.content as { text: string }[])[0].text).toBe(
        NO_DATABASE,
      );
      expect(stderr).toContain("No DATABASE_URL");
    } finally {
      await client.close();
    }
  }, 30_000);

  it("does not start with a database but no workspace id", () => {
    const run = start({ DATABASE_URL: "postgres://user:pw@127.0.0.1:9/db" });
    expect(run.status).toBe(1);
    expect(run.stdout).toBe("");
    expect(run.stderr).toContain("Set FORTUNATELY_WORKSPACE_ID");
  }, 30_000);

  it("lists every problem with the model settings at once", () => {
    const run = start({ FORTUNATELY_PROVIDER: "openai" });
    expect(run.status).toBe(1);
    expect(run.stdout).toBe("");
    expect(run.stderr).toContain("Set OPENAI_API_KEY");
    expect(run.stderr).toContain("FORTUNATELY_MODEL");
  }, 30_000);
});
