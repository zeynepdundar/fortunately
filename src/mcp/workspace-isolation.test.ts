/**
 * The MCP tools against a real Postgres (PGlite, in memory) with the app's migrations:
 * nothing is mocked but the model, so these tests prove that one workspace's server
 * cannot read or change another workspace's postings.
 */
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite-pgvector";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";
import type { McpConfig } from "./config";

const db = drizzle(new PGlite({ extensions: { vector } }), { schema });

vi.mock("server-only", () => ({}));
vi.mock("@/db", () => ({ isDbEnabled: () => true, getDb: () => db }));

const { createServer } = await import("./server");
const { NOT_MATCHABLE } = await import("./analyze-tools");
const { KEYWORD_ONLY } = await import("./search-tool");
const { saveProfile } = await import("@/lib/persistence/profile");

const POSTING = `Frontend Engineer at Acme in Berlin, Germany. Remote friendly.
Must have: React. Must have: Go.
Nice to have: GraphQL.`;

/** What the model answers: requirements for an extraction, verdicts for a match. */
const EXTRACTION = {
  facts: {
    title: "Frontend Engineer",
    company: "Acme",
    country: "DE",
    city: "Berlin",
    workMode: "remote",
    relocation: "not_stated",
  },
  mustHave: [
    {
      text: "React",
      category: "technology",
      skills: ["react"],
      anyOf: false,
      minYears: null,
    },
    {
      text: "Go",
      category: "technology",
      skills: ["go"],
      anyOf: false,
      minYears: null,
    },
  ],
  niceToHave: [
    {
      text: "GraphQL",
      category: "technology",
      skills: ["graphql"],
      anyOf: false,
      minYears: null,
    },
  ],
};
const MATCHES = {
  matches: [
    {
      requirementIndex: 0,
      verdict: "met",
      evidenceLines: [2],
      rationale: "Built with React.",
    },
    {
      requirementIndex: 1,
      verdict: "missing",
      evidenceLines: [],
      rationale: "No Go.",
    },
    // Line 99 does not exist: the server must turn this into missing.
    {
      requirementIndex: 2,
      verdict: "met",
      evidenceLines: [99],
      rationale: "GraphQL.",
    },
  ],
};

const model = new MockLanguageModelV4({
  doStream: async ({ prompt }) => {
    const isMatch = JSON.stringify(prompt).includes("<cv>");
    const text = JSON.stringify(isMatch ? MATCHES : EXTRACTION);
    return {
      stream: simulateReadableStream({
        chunks: [
          { type: "text-start", id: "t" },
          { type: "text-delta", id: "t", delta: text },
          { type: "text-end", id: "t" },
          {
            type: "finish",
            finishReason: { unified: "stop", raw: undefined },
            usage: {
              inputTokens: {
                total: 1,
                noCache: 1,
                cacheRead: undefined,
                cacheWrite: undefined,
              },
              outputTokens: { total: 1, text: 1, reasoning: undefined },
            },
          },
        ],
      }),
    };
  },
});

async function connect(workspaceId: string) {
  const config: McpConfig = {
    workspaceId,
    provider: "ollama",
    modelId: "qwen3:8b",
    disableThinking: true,
  };
  const server = createServer({ config, model });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test", version: "0" });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  return client;
}

async function call(
  client: Client,
  name: string,
  args: Record<string, unknown> = {},
) {
  const result = await client.callTool({ name, arguments: args });
  const blocks = result.content as { text: string }[];
  return {
    isError: result.isError ?? false,
    text: blocks[0].text,
    data: result.isError ? null : JSON.parse(blocks.at(-1)!.text),
  };
}

const listAll = async (client: Client) =>
  (await call(client, "list_postings", { section: "all" })).data;

let mine: Client;
let theirs: Client;
let analysisId: string;

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "drizzle" });
  const [a, b] = await db
    .insert(schema.workspaces)
    .values([{}, {}])
    .returning({ id: schema.workspaces.id });
  await saveProfile(a.id, {
    cvText:
      "Frontend Engineer at Initech, 2020 to present\nBuilt a design system in React",
    yearsOfExperience: 6,
    targetCountries: ["DE"],
    relocationNeeded: false,
  });
  mine = await connect(a.id);
  theirs = await connect(b.id);

  const fit = await call(mine, "check_fit", { posting: POSTING });
  expect(fit.isError).toBe(false);
  analysisId = fit.data.analysisId;
});

describe("one workspace end to end", () => {
  it("saves a checked posting where list_postings finds it", async () => {
    const { postings } = await listAll(mine);
    expect(postings).toHaveLength(1);
    expect(postings[0]).toMatchObject({
      analysisId,
      title: "Frontend Engineer",
      matched: true,
      mustHaves: { met: 1, missing: 1, total: 2 },
    });
  });

  it("stores verdicts checked against the CV", async () => {
    const { contents } = await mine.readResource({
      uri: `fortunately://analyses/${analysisId}`,
    });
    const analysis = JSON.parse((contents[0] as { text: string }).text);
    expect(
      analysis.requirements.map((r: { verdict: string }) => r.verdict),
    ).toEqual(["met", "missing", "missing"]);
    expect(analysis.requirements[0].evidence).toEqual([
      { n: 2, text: "Built a design system in React" },
    ]);
    expect(analysis.requirements[2].note).toBe(
      "Cited a CV line that does not exist.",
    );
  });

  it("finds the checked posting by search, by keyword without an embedder", async () => {
    const found = await call(mine, "search_postings", { query: "Go" });
    expect(found.data.mode).toBe("keyword");
    expect(found.data.postings).toHaveLength(1);
    expect(found.data.postings[0].uri).toBe(
      `fortunately://analyses/${analysisId}`,
    );
    expect(found.data.postings[0].passages[0]).toMatchObject({
      kind: "requirement",
      text: "Go",
    });
    expect(found.text).toContain(KEYWORD_ONLY);
  });

  it("changes the status", async () => {
    await call(mine, "set_status", { analysisId, status: "applied" });
    const { postings } = await listAll(mine);
    expect(postings[0]).toMatchObject({
      status: "applied",
      section: "in_progress",
    });
  });
});

describe("another workspace", () => {
  it("does not list the postings or count them in insights", async () => {
    expect(await listAll(theirs)).toEqual({ total: 0, postings: [] });
    const { data } = await call(theirs, "get_insights");
    expect(data.gaps).toEqual([]);
    expect(Object.values(data.status).every((n) => n === 0)).toBe(true);
    const { resources } = await theirs.listResources();
    expect(resources.map((r) => r.uri)).toEqual(["fortunately://cv"]);
  });

  it("cannot read the analysis or the CV", async () => {
    await expect(
      theirs.readResource({ uri: `fortunately://analyses/${analysisId}` }),
    ).rejects.toThrow(/No analysis/);
    const { contents } = await theirs.readResource({ uri: "fortunately://cv" });
    expect((contents[0] as { text: string }).text).toMatch(/^No CV yet/);
  });

  it("cannot match the analysis", async () => {
    expect(await call(theirs, "match_cv", { analysisId })).toMatchObject({
      isError: true,
      text: NOT_MATCHABLE.not_found,
    });
  });

  it("cannot change its status", async () => {
    expect(
      await call(theirs, "set_status", { analysisId, status: "rejected" }),
    ).toMatchObject({ isError: true, text: NOT_MATCHABLE.not_found });
    const { postings } = await listAll(mine);
    expect(postings[0].status).toBe("applied");
  });

  it("cannot find the posting by search", async () => {
    const found = await call(theirs, "search_postings", {
      query: "React Go GraphQL Frontend Engineer Acme",
    });
    expect(found.data.postings).toEqual([]);
    expect(found.text).toMatch(/^No saved posting matches/);
  });

  it("saves its own postings apart, and cannot match them without a CV", async () => {
    const extracted = await call(theirs, "extract_requirements", {
      posting: POSTING,
    });
    expect(extracted.isError).toBe(false);
    expect(extracted.data.analysisId).not.toBe(analysisId);

    expect(
      await call(theirs, "match_cv", { analysisId: extracted.data.analysisId }),
    ).toMatchObject({ isError: true, text: NOT_MATCHABLE.no_cv });
    expect((await listAll(theirs)).total).toBe(1);
    expect((await listAll(mine)).total).toBe(1);
  });
});
