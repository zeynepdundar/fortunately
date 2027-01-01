import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ListedAnalysis } from "@/lib/criteria/postings-list";
import { DEFAULT_CRITERIA } from "@/lib/criteria/config";
import type { McpConfig } from "./config";

const WS = "11111111-1111-4111-8111-111111111111";
const A1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

const requirement = (text: string, skill: string) => ({
  text,
  kind: "must" as const,
  category: "technology" as const,
  skills: [skill],
  anyOf: false,
  minYears: null,
});

const analyses: ListedAnalysis[] = [
  {
    analysisId: A1,
    postingId: "p-1",
    status: "new",
    statusChangedAt: null,
    title: "Frontend Engineer",
    company: "Acme",
    city: "Berlin",
    country: "DE",
    workMode: "remote",
    relocation: "yes",
    createdAt: new Date("2026-12-01T10:00:00Z"),
    requirements: [requirement("React", "react"), requirement("Go", "go")],
    matches: [{ verdict: "met" }, { verdict: "missing" }],
  },
  {
    analysisId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    postingId: "p-2",
    status: "applied",
    statusChangedAt: new Date("2026-12-10T10:00:00Z"),
    title: "Fullstack Engineer",
    company: "Globex",
    city: "Amsterdam",
    country: "NL",
    workMode: "hybrid",
    relocation: "not_stated",
    createdAt: new Date("2026-12-02T10:00:00Z"),
    requirements: [requirement("TypeScript", "typescript")],
    matches: [],
  },
];

// The server also registers the analysis tools; this file does not run them.
vi.mock("@/lib/services/analyze", () => ({ extractAndSave: vi.fn() }));
vi.mock("@/lib/services/search-postings", () => ({
  searchPostings: vi.fn(),
}));
vi.mock("@/lib/services/match", () => ({ matchAndSave: vi.fn() }));
vi.mock("@/lib/persistence/postings", () => ({
  listLatestAnalyses: vi.fn(async () => analyses),
}));
vi.mock("@/lib/persistence/profile", () => ({
  getProfile: vi.fn(async () => null),
  getCriteria: vi.fn(async () => ({
    config: DEFAULT_CRITERIA,
    isDefault: true,
  })),
  getActiveCvLines: vi.fn(async () => [
    { n: 1, text: "Frontend Engineer at Initech, 2020 to present" },
    { n: 2, text: "Built a design system in React" },
  ]),
}));
vi.mock("@/lib/persistence/analyses", () => ({
  getAnalysis: vi.fn(async (id: string) =>
    id === A1
      ? {
          id: A1,
          status: "done",
          provider: "ollama",
          model: "qwen3:8b",
          promptVersion: "extract-v10",
          latencyMs: 1000,
          createdAt: new Date("2026-12-01T10:00:00Z"),
          jobTitle: "Frontend Engineer",
          company: "Acme",
          country: "DE",
          city: "Berlin",
          workMode: "remote",
          relocation: "yes",
          postingId: "p-1",
          postingTitle: "Frontend Engineer",
          postingText: "We need React and Go.",
          postingStatus: "new",
          statusChangedAt: null,
          cvId: "cv-1",
          requirements: [
            requirement("React", "react"),
            requirement("Go", "go"),
          ],
          matches: [
            {
              requirementIndex: 0,
              verdict: "met",
              evidence: [{ n: 2, text: "Built a design system in React" }],
              rationale: "Built with React.",
              verified: true,
              downgradedFrom: null,
            },
            {
              requirementIndex: 1,
              verdict: "missing",
              evidence: [],
              rationale: "No Go.",
              verified: false,
              downgradedFrom: null,
            },
          ],
        }
      : null,
  ),
}));

const { createServer } = await import("./server");
const { NO_DATABASE } = await import("./read-tools");
const { listLatestAnalyses } = await import("@/lib/persistence/postings");
const { getAnalysis } = await import("@/lib/persistence/analyses");
const { getActiveCvLines } = await import("@/lib/persistence/profile");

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

async function call(client: Client, name: string, args = {}) {
  const result = await client.callTool({ name, arguments: args });
  const [first] = result.content as { type: string; text: string }[];
  return {
    isError: result.isError ?? false,
    text: first.text,
    data: result.isError ? null : JSON.parse(first.text),
  };
}

/** The text of a resource's first content block. */
const firstText = (contents: ({ text: string } | { blob: string })[]) => {
  const [first] = contents;
  if (!("text" in first)) throw new Error("expected text content");
  return first.text;
};

afterEach(() => vi.clearAllMocks());

describe("read-only tools", () => {
  it("lists them as read-only", async () => {
    const { tools } = await (await connect()).listTools();
    const byName = Object.fromEntries(tools.map((t) => [t.name, t]));

    expect(Object.keys(byName)).toEqual(
      expect.arrayContaining(["list_postings", "get_insights"]),
    );
    expect(byName.list_postings.annotations?.readOnlyHint).toBe(true);
    expect(byName.get_insights.annotations?.readOnlyHint).toBe(true);
  });

  it("lists postings still to decide by default, from the configured workspace", async () => {
    const { data } = await call(await connect(), "list_postings");

    expect(listLatestAnalyses).toHaveBeenCalledWith(WS);
    expect(data.total).toBe(1);
    expect(data.postings[0]).toMatchObject({
      analysisId: A1,
      title: "Frontend Engineer",
      status: "new",
      matched: true,
      mustHaves: { met: 1, missing: 1, total: 2 },
      uri: `fortunately://analyses/${A1}`,
    });
  });

  it("filters by section and country", async () => {
    const client = await connect();

    const all = await call(client, "list_postings", { section: "all" });
    expect(all.data.total).toBe(2);

    const inProgress = await call(client, "list_postings", {
      section: "in_progress",
    });
    expect(
      inProgress.data.postings.map((p: { title: string }) => p.title),
    ).toEqual(["Fullstack Engineer"]);

    const nl = await call(client, "list_postings", {
      section: "all",
      country: "nl",
    });
    expect(nl.data.total).toBe(1);
  });

  it("rejects an unknown section", async () => {
    const result = await call(await connect(), "list_postings", {
      section: "favourites",
    });
    expect(result.isError).toBe(true);
  });

  it("returns insights with the must-haves the CV misses", async () => {
    const { data } = await call(await connect(), "get_insights");

    expect(data.status).toMatchObject({ new: 1, applied: 1 });
    expect(data.gaps).toEqual([
      expect.objectContaining({ asked: 1, missing: 1 }),
    ]);
    expect(data.countries).toHaveLength(2);
  });

  it("says what to set when there is no database", async () => {
    const result = await call(
      await connect({ workspaceId: null }),
      "get_insights",
    );

    expect(result).toMatchObject({ isError: true, text: NO_DATABASE });
    expect(listLatestAnalyses).not.toHaveBeenCalled();
  });
});

describe("resources", () => {
  it("serves the CV as numbered lines", async () => {
    const { contents } = await (
      await connect()
    ).readResource({
      uri: "fortunately://cv",
    });

    expect(getActiveCvLines).toHaveBeenCalledWith(WS);
    expect(firstText(contents)).toBe(
      "1| Frontend Engineer at Initech, 2020 to present\n2| Built a design system in React",
    );
  });

  it("serves an analysis with each requirement's verdict and evidence", async () => {
    const { contents } = await (
      await connect()
    ).readResource({
      uri: `fortunately://analyses/${A1}`,
    });
    const analysis = JSON.parse(firstText(contents));

    expect(getAnalysis).toHaveBeenCalledWith(A1, WS);
    expect(analysis.requirements[0]).toMatchObject({
      text: "React",
      verdict: "met",
      evidence: [{ n: 2, text: "Built a design system in React" }],
    });
    expect(analysis.requirements[1]).toMatchObject({
      verdict: "missing",
      note: "Cited a CV line that does not exist.",
    });
    expect(analysis.posting).toBe("We need React and Go.");
  });

  it("does not serve an analysis outside the workspace", async () => {
    const client = await connect();
    await expect(
      client.readResource({
        uri: "fortunately://analyses/cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      }),
    ).rejects.toThrow(/No analysis/);
    await expect(
      client.readResource({ uri: "fortunately://analyses/not-a-uuid" }),
    ).rejects.toThrow(/No analysis/);
  });

  it("lists every saved analysis as a resource", async () => {
    const { resources } = await (await connect()).listResources();
    expect(resources.map((r) => r.name)).toEqual(
      expect.arrayContaining([
        "Frontend Engineer · Acme",
        "Fullstack Engineer · Globex",
        "cv",
      ]),
    );
  });
});
