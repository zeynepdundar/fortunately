import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { McpConfig } from "./config";

const WS = "11111111-1111-4111-8111-111111111111";
const A1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const P1 = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";

vi.mock("@/lib/services/analyze", () => ({ extractAndSave: vi.fn() }));
vi.mock("@/lib/services/search-postings", () => ({
  searchPostings: vi.fn(),
}));
vi.mock("@/lib/services/match", () => ({ matchAndSave: vi.fn() }));
vi.mock("@/lib/persistence/profile", () => ({
  getProfile: vi.fn(),
  getCriteria: vi.fn(),
  getActiveCvLines: vi.fn(),
}));
vi.mock("@/lib/persistence/postings", () => ({
  listLatestAnalyses: vi.fn(async () => []),
  setPostingStatus: vi.fn(async () => true),
}));
vi.mock("@/lib/persistence/analyses", () => ({
  getAnalysis: vi.fn(async (id: string, ws: string) =>
    id === A1 && ws === WS
      ? {
          id: A1,
          postingId: P1,
          jobTitle: "Frontend Engineer",
          postingTitle: null,
          company: "Acme",
          postingStatus: "new",
        }
      : null,
  ),
}));

const { createServer } = await import("./server");
const { NO_DATABASE } = await import("./read-tools");
const { NOT_MATCHABLE } = await import("./analyze-tools");
const { setPostingStatus } = await import("@/lib/persistence/postings");

const config: McpConfig = {
  workspaceId: WS,
  provider: "ollama",
  modelId: "qwen3:8b",
  disableThinking: true,
};

async function connect(overrides: Partial<McpConfig> = {}) {
  const server = createServer({
    config: { ...config, ...overrides },
    model: "mock-model" as never,
  });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test", version: "0" });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  return client;
}

async function setStatus(client: Client, args: Record<string, unknown>) {
  const result = await client.callTool({ name: "set_status", arguments: args });
  const [first, second] = result.content as { text: string }[];
  return {
    isError: result.isError ?? false,
    text: first.text,
    data: second ? JSON.parse(second.text) : null,
  };
}

afterEach(() => vi.clearAllMocks());

describe("set_status", () => {
  it("sets the status of the analysis' posting in the workspace", async () => {
    const { text, data } = await setStatus(await connect(), {
      analysisId: A1,
      status: "applied",
    });

    expect(setPostingStatus).toHaveBeenCalledWith(WS, P1, "applied");
    expect(text).toBe(
      "Frontend Engineer · Acme: New → Applied. It is under In progress on the web app's Job postings page.",
    );
    expect(data).toMatchObject({
      postingId: P1,
      previous: "new",
      status: "applied",
    });
  });

  it("is listed as an idempotent write", async () => {
    const { tools } = await (await connect()).listTools();
    const tool = tools.find((t) => t.name === "set_status");
    expect(tool?.annotations).toMatchObject({
      readOnlyHint: false,
      idempotentHint: true,
    });
  });

  it("rejects an unknown status", async () => {
    const result = await setStatus(await connect(), {
      analysisId: A1,
      status: "favourite",
    });
    expect(result.isError).toBe(true);
    expect(setPostingStatus).not.toHaveBeenCalled();
  });

  it("does not touch a posting outside the workspace", async () => {
    const result = await setStatus(await connect(), {
      analysisId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      status: "skipped",
    });
    expect(result).toMatchObject({
      isError: true,
      text: NOT_MATCHABLE.not_found,
    });
    expect(setPostingStatus).not.toHaveBeenCalled();
  });

  it("needs a workspace", async () => {
    const result = await setStatus(await connect({ workspaceId: null }), {
      analysisId: A1,
      status: "applied",
    });
    expect(result).toMatchObject({ isError: true, text: NO_DATABASE });
  });
});

describe("fit-check prompt", () => {
  it("asks the agent to check fit, quote CV lines and let the user decide", async () => {
    const client = await connect();
    const { prompts } = await client.listPrompts();
    expect(prompts.map((p) => p.name)).toEqual(["fit-check"]);
    expect(prompts[0].arguments).toEqual([
      expect.objectContaining({ name: "posting", required: true }),
    ]);

    const { messages } = await client.getPrompt({
      name: "fit-check",
      arguments: { posting: "  Frontend Engineer at Acme. React.  " },
    });
    expect(messages).toHaveLength(1);
    const { content } = messages[0];
    if (content.type !== "text") throw new Error("expected text");
    expect(content.text).toContain("Run check_fit");
    expect(content.text).toContain("never write evidence of your own");
    expect(content.text).toContain("run set_status only after I answer");
    expect(content.text).toContain(
      '"""\nFrontend Engineer at Acme. React.\n"""',
    );
  });
});
