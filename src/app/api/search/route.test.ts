import { afterEach, describe, expect, it, vi } from "vitest";

let dbEnabled = true;
let ollamaEnabled = true;

vi.mock("@/db", () => ({ isDbEnabled: () => dbEnabled }));
vi.mock("@/lib/ai/provider", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ai/provider")>()),
  isOllamaEnabled: () => ollamaEnabled,
}));
vi.mock("@/lib/persistence/workspace", () => ({
  readWorkspaceId: vi.fn(async () => "ws-1"),
}));
vi.mock("@/lib/services/search-postings", () => ({
  searchPostings: vi.fn(async () => ({
    mode: "hybrid",
    hits: [
      {
        postingId: "p-1",
        analysisId: "a-1",
        title: "Platform Engineer",
        company: "Acme",
        country: "DE",
        status: "new",
        score: 0.03,
        chunks: [
          {
            id: "c-1",
            kind: "section",
            text: "Relocation to Berlin.",
            score: 0.03,
            foundBy: ["keyword", "vector"],
          },
        ],
      },
    ],
  })),
}));

const { POST } = await import("./route");
const { readWorkspaceId } = await import("@/lib/persistence/workspace");
const { searchPostings } = await import("@/lib/services/search-postings");
const { KEY_HEADER } = await import("@/lib/api/extract-contract");

function request(body: unknown, key?: string) {
  return new Request("http://localhost/api/search", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(key ? { [KEY_HEADER]: key } : {}),
    },
    body: JSON.stringify(body),
  });
}

const embedderOf = () =>
  vi.mocked(searchPostings).mock.calls[0][0].embedder ?? null;

afterEach(() => {
  vi.clearAllMocks();
  dbEnabled = true;
  ollamaEnabled = true;
});

describe("POST /api/search", () => {
  it("returns the workspace's matching postings with their passages", async () => {
    const res = await POST(
      request({ query: " relocation ", provider: "ollama" }),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      mode: "hybrid",
      postings: [
        {
          analysisId: "a-1",
          title: "Platform Engineer",
          company: "Acme",
          country: "DE",
          status: "new",
          passages: [
            { id: "c-1", kind: "section", text: "Relocation to Berlin." },
          ],
        },
      ],
    });
    expect(searchPostings).toHaveBeenCalledWith(
      expect.objectContaining({ workspaceId: "ws-1", query: "relocation" }),
    );
  });

  it("embeds with the chosen provider's model", async () => {
    await POST(request({ query: "x", provider: "ollama" }));
    expect(embedderOf()?.id).toBe("ollama:nomic-embed-text");
  });

  it("searches by keyword only with Anthropic, which has no embeddings", async () => {
    await POST(request({ query: "x", provider: "anthropic" }, "sk-ant"));
    expect(embedderOf()).toBeNull();
  });

  it("searches by keyword only where Ollama is disabled (hosted)", async () => {
    ollamaEnabled = false;
    await POST(request({ query: "x", provider: "ollama" }));
    expect(embedderOf()).toBeNull();
  });

  it("returns nothing for a visitor without a workspace", async () => {
    vi.mocked(readWorkspaceId).mockResolvedValueOnce(null);
    const res = await POST(request({ query: "x", provider: "ollama" }));
    expect(await res.json()).toEqual({ mode: "keyword", postings: [] });
    expect(searchPostings).not.toHaveBeenCalled();
  });

  it("explains that search needs a database", async () => {
    dbEnabled = false;
    const res = await POST(request({ query: "x", provider: "ollama" }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("db_required");
  });

  it("rejects an empty query", async () => {
    const res = await POST(request({ query: "  ", provider: "ollama" }));
    expect(res.status).toBe(400);
    expect((await res.json()).issues.query).toEqual(["Type what to look for."]);
  });
});
