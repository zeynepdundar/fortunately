import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Extraction } from "@/lib/schemas";
import type { McpConfig } from "./config";

const WS = "11111111-1111-4111-8111-111111111111";
const A1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const POSTING =
  "Frontend Engineer at Acme in Berlin. You know React well and have shipped Go services. Remote friendly, relocation offered.";

const requirement = (text: string, skill: string, kind: "must" | "nice") => ({
  text,
  kind,
  category: "technology" as const,
  skills: [skill],
  anyOf: false,
  minYears: null,
});

const extraction: Extraction = {
  facts: {
    title: "Frontend Engineer",
    company: "Acme",
    country: "DE",
    city: "Berlin",
    workMode: "remote",
    relocation: "yes",
  },
  requirements: [
    requirement("React", "react", "must"),
    requirement("Go", "go", "must"),
    requirement("GraphQL", "graphql", "nice"),
  ],
};

const checked = [
  {
    requirementIndex: 0,
    verdict: "met" as const,
    evidence: [{ n: 2, text: "Built a design system in React" }],
    rationale: "Built with React.",
    verified: true,
    downgradedFrom: null,
  },
  {
    requirementIndex: 1,
    verdict: "missing" as const,
    evidence: [],
    rationale: "No Go.",
    verified: false,
    downgradedFrom: null,
  },
  {
    requirementIndex: 2,
    verdict: "partial" as const,
    evidence: [{ n: 3, text: "Wrote REST and GraphQL clients" }],
    rationale: "Used GraphQL as a client.",
    verified: true,
    downgradedFrom: "met" as const,
  },
];

vi.mock("@/lib/services/analyze", () => ({
  extractAndSave: vi.fn(async () => ({ analysisId: A1, extraction })),
}));
vi.mock("@/lib/services/search-postings", () => ({
  searchPostings: vi.fn(),
}));
vi.mock("@/lib/services/match", () => ({
  matchAndSave: vi.fn(async () => ({ status: "ready", matches: checked })),
}));
vi.mock("@/lib/persistence/postings", () => ({
  listLatestAnalyses: vi.fn(async () => []),
}));
vi.mock("@/lib/persistence/profile", () => ({
  getProfile: vi.fn(async () => null),
  getCriteria: vi.fn(async () => null),
  getActiveCvLines: vi.fn(async () => null),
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
          postingText: POSTING,
          postingStatus: "new",
          statusChangedAt: null,
          cvId: "cv-1",
          requirements: extraction.requirements,
          // What was saved before: the tool must report this run's verdicts.
          matches: [],
        }
      : null,
  ),
}));

const { createServer } = await import("./server");
const { NO_DATABASE } = await import("./read-tools");
const { NOT_MATCHABLE, NO_EXTRACTION } = await import("./analyze-tools");
const { extractAndSave } = await import("@/lib/services/analyze");
const { matchAndSave } = await import("@/lib/services/match");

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

/** A tool's summary (first block) and, on success, its data (second block). */
async function call(client: Client, name: string, args = {}) {
  const result = await client.callTool({ name, arguments: args });
  const [first, second] = result.content as { type: string; text: string }[];
  return {
    isError: result.isError ?? false,
    text: first.text,
    data: second ? JSON.parse(second.text) : null,
  };
}

afterEach(() => vi.clearAllMocks());

describe("analysis tools", () => {
  it("are listed as tools that write", async () => {
    const { tools } = await (await connect()).listTools();
    const byName = Object.fromEntries(tools.map((t) => [t.name, t]));

    for (const name of ["extract_requirements", "match_cv", "check_fit"]) {
      expect(byName[name].annotations?.readOnlyHint).toBe(false);
      expect(byName[name].annotations?.destructiveHint).toBe(false);
    }
  });

  it("extracts a posting into the configured workspace", async () => {
    const { text, data } = await call(await connect(), "extract_requirements", {
      posting: POSTING,
    });

    expect(extractAndSave).toHaveBeenCalledWith(
      expect.objectContaining({
        posting: POSTING,
        provider: "ollama",
        modelId: "qwen3:8b",
        disableThinking: true,
      }),
    );
    const { resolveWorkspaceId } = vi.mocked(extractAndSave).mock.calls[0][0];
    expect(await resolveWorkspaceId()).toBe(WS);

    expect(text).toContain(
      "Frontend Engineer · Acme (Berlin, DE, remote): 2 must-haves, 1 nice-to-haves.",
    );
    expect(data).toMatchObject({
      analysisId: A1,
      uri: `fortunately://analyses/${A1}`,
      mustHave: [{ text: "React" }, { text: "Go" }],
      niceToHave: [{ text: "GraphQL" }],
    });
  });

  it("rejects a posting too short to analyse", async () => {
    const result = await call(await connect(), "extract_requirements", {
      posting: "React dev",
    });
    expect(result.isError).toBe(true);
    expect(extractAndSave).not.toHaveBeenCalled();
  });

  it("says so when the model gives no valid output", async () => {
    vi.mocked(extractAndSave).mockResolvedValueOnce({
      analysisId: A1,
      extraction: null,
    });
    const result = await call(await connect(), "extract_requirements", {
      posting: POSTING,
    });
    expect(result).toMatchObject({ isError: true, text: NO_EXTRACTION });
  });

  it("matches with this run's verdicts and only the CV lines that back them", async () => {
    const { text, data } = await call(await connect(), "match_cv", {
      analysisId: A1,
    });

    expect(matchAndSave).toHaveBeenCalledWith(
      expect.objectContaining({ analysisId: A1, workspaceId: WS }),
    );
    expect(text).toContain(
      "Frontend Engineer · Acme: 1 of 2 must-haves met; 0 of 1 nice-to-haves met, 1 partly.",
    );
    expect(text).toContain("Missing must-haves: Go.");
    expect(data.mustHaves).toEqual({
      met: 1,
      partial: 0,
      missing: 1,
      total: 2,
    });
    expect(data.requirements).toEqual([
      {
        text: "React",
        kind: "must",
        verdict: "met",
        evidence: [{ n: 2, text: "Built a design system in React" }],
        rationale: "Built with React.",
      },
      {
        text: "Go",
        kind: "must",
        verdict: "missing",
        evidence: [],
        rationale: "No Go.",
        note: "Cited a CV line that does not exist.",
      },
      {
        text: "GraphQL",
        kind: "nice",
        verdict: "partial",
        evidence: [{ n: 3, text: "Wrote REST and GraphQL clients" }],
        rationale: "Used GraphQL as a client.",
        downgradedFrom: "met",
      },
    ]);
  });

  it.each(["not_found", "running", "no_requirements", "no_cv"] as const)(
    "explains a posting that cannot be matched (%s)",
    async (status) => {
      vi.mocked(matchAndSave).mockResolvedValueOnce({ status });
      const result = await call(await connect(), "match_cv", {
        analysisId: A1,
      });
      expect(result).toMatchObject({
        isError: true,
        text: NOT_MATCHABLE[status],
      });
    },
  );

  it("does not match an analysis outside the workspace", async () => {
    // The service finds nothing for another workspace's analysis.
    vi.mocked(matchAndSave).mockResolvedValueOnce({ status: "not_found" });
    const other = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    const result = await call(await connect(), "match_cv", {
      analysisId: other,
    });
    expect(matchAndSave).toHaveBeenCalledWith(
      expect.objectContaining({ analysisId: other, workspaceId: WS }),
    );
    expect(result.isError).toBe(true);
  });

  it("checks fit in one step and reports progress", async () => {
    const client = await connect();
    const steps: string[] = [];
    const result = await client.callTool(
      { name: "check_fit", arguments: { posting: POSTING } },
      undefined,
      { onprogress: (p) => steps.push(p.message ?? "") },
    );
    const [summary] = result.content as { text: string }[];

    expect(extractAndSave).toHaveBeenCalledOnce();
    expect(matchAndSave).toHaveBeenCalledWith(
      expect.objectContaining({ analysisId: A1, workspaceId: WS }),
    );
    expect(summary.text).toContain("1 of 2 must-haves met");
    expect(steps).toEqual([
      "Reading the posting",
      "Matching against your CV",
      "Done",
    ]);
  });

  it("does not match when the extraction could not be saved", async () => {
    vi.mocked(extractAndSave).mockResolvedValueOnce({
      analysisId: null,
      extraction,
    });
    const result = await call(await connect(), "check_fit", {
      posting: POSTING,
    });
    expect(result.isError).toBe(true);
    expect(matchAndSave).not.toHaveBeenCalled();
  });

  it("needs a workspace to match", async () => {
    const client = await connect({ workspaceId: null });
    for (const [name, args] of [
      ["match_cv", { analysisId: A1 }],
      ["check_fit", { posting: POSTING }],
    ] as const) {
      expect(await call(client, name, args)).toMatchObject({
        isError: true,
        text: NO_DATABASE,
      });
    }
    expect(extractAndSave).not.toHaveBeenCalled();
    expect(matchAndSave).not.toHaveBeenCalled();
  });
});
