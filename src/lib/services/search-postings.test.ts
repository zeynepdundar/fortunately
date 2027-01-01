/**
 * Posting search on a real Postgres (PGlite with pgvector) with the app's migrations.
 * The embedder is a fake that maps words to topics, so what vector search finds is
 * predictable: "moving abroad" and "relocation" land on the same axis, with no word in
 * common.
 */
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite-pgvector";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";
import {
  EMBEDDING_DIMENSIONS,
  analyses,
  postings,
  requirements,
  workspaces,
} from "@/db/schema";
import type { Embedder } from "@/lib/ai/embedding";
import type { ApplicationStatus } from "@/lib/application-status";

const db = drizzle(new PGlite({ extensions: { vector } }), { schema });

vi.mock("server-only", () => ({}));
vi.mock("@/db", () => ({ isDbEnabled: () => true, getDb: () => db }));

const { indexAnalysis } = await import("./index-posting");
const { searchPostings } = await import("./search-postings");
const { distinctiveWords } = await import("@/lib/persistence/search");

const TOPICS: string[][] = [
  ["kubernetes", "container", "orchestration", "docker"],
  ["relocation", "relocate", "moving", "abroad", "visa"],
  ["react", "frontend", "ui"],
  ["payments", "fintech", "banking"],
];

/** One axis per topic; a text points at the topics its words belong to. */
const topicEmbedder: Embedder = {
  id: "test:topics",
  embed: async (values) =>
    values.map((v) => {
      const words: string[] = v.toLowerCase().match(/[a-z]+/g) ?? [];
      const vec: number[] = Array.from(
        { length: EMBEDDING_DIMENSIONS },
        (_, i) =>
          i < TOPICS.length && TOPICS[i].some((t) => words.includes(t)) ? 1 : 0,
      );
      vec[EMBEDDING_DIMENSIONS - 1] = 0.01; // never the zero vector
      return vec;
    }),
};

let ws: string;
let other: string;
const ids: Record<string, string> = {};

async function addPosting(
  workspaceId: string,
  name: string,
  reqs: string[],
  text: string,
  {
    country = "DE",
    status = "new",
  }: { country?: string; status?: ApplicationStatus } = {},
) {
  const [posting] = await db
    .insert(postings)
    .values({
      workspaceId,
      rawText: text,
      contentHash: name,
      title: name,
      status,
    })
    .returning();
  const [analysis] = await db
    .insert(analyses)
    .values({
      postingId: posting.id,
      provider: "ollama",
      model: "m",
      promptVersion: "v",
      status: "done",
      jobTitle: name,
      company: "Co",
      country,
    })
    .returning();
  await db.insert(requirements).values(
    reqs.map((t, position) => ({
      analysisId: analysis.id,
      position,
      text: t,
      kind: "must" as const,
      category: "technology" as const,
    })),
  );
  await indexAnalysis(analysis.id, topicEmbedder);
  ids[name] = posting.id;
}

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "drizzle" });
  [{ id: ws }] = await db.insert(workspaces).values({}).returning();
  [{ id: other }] = await db.insert(workspaces).values({}).returning();

  await addPosting(
    ws,
    "Platform Engineer",
    ["Kubernetes in production", "Terraform"],
    "We run our own clusters. Visa sponsorship and relocation to Berlin are offered.",
  );
  await addPosting(
    ws,
    "Frontend Engineer",
    ["React and TypeScript", "Accessibility"],
    "You will build the UI of a payments product.",
    { country: "NL", status: "applied" },
  );
  await addPosting(
    ws,
    "Backend Engineer",
    ["Go", "PostgreSQL"],
    "A banking platform team in Amsterdam.",
    { country: "NL" },
  );
  await addPosting(
    other,
    "Secret Kubernetes Job",
    ["Kubernetes"],
    "Another workspace's posting about relocation.",
  );
});

const titles = (r: Awaited<ReturnType<typeof searchPostings>>) =>
  r.hits.map((h) => h.title);

describe("searchPostings", () => {
  it("finds an exact term by keyword", async () => {
    const r = await searchPostings({ workspaceId: ws, query: "Terraform" });
    expect(r.mode).toBe("keyword");
    expect(titles(r)).toEqual(["Platform Engineer"]);
    expect(r.hits[0].chunks[0]).toMatchObject({
      kind: "requirement",
      text: "Terraform",
      foundBy: ["keyword"],
    });
  });

  it("matches a question's words with OR, stemmed", async () => {
    const r = await searchPostings({
      workspaceId: ws,
      query: "which jobs are relocating people?",
    });
    expect(titles(r)[0]).toBe("Platform Engineer");
  });

  it("finds by meaning with no word in common, only with vectors", async () => {
    const query = "help with moving abroad";
    const keyword = await searchPostings({ workspaceId: ws, query });
    expect(keyword.hits).toEqual([]);

    const hybrid = await searchPostings({
      workspaceId: ws,
      query,
      embedder: topicEmbedder,
    });
    expect(hybrid.mode).toBe("hybrid");
    expect(titles(hybrid)[0]).toBe("Platform Engineer");
    expect(hybrid.hits[0].chunks[0].text).toContain("relocation");
    expect(hybrid.hits[0].chunks[0].foundBy).toEqual(["vector"]);
  });

  it("ranks a chunk both retrievers agree on first", async () => {
    const r = await searchPostings({
      workspaceId: ws,
      query: "React",
      embedder: topicEmbedder,
    });
    expect(r.hits[0].title).toBe("Frontend Engineer");
    expect(r.hits[0].chunks[0].foundBy).toEqual(["keyword", "vector"]);
  });

  it("links every hit to its analysis", async () => {
    const r = await searchPostings({ workspaceId: ws, query: "Go" });
    expect(r.hits[0]).toMatchObject({
      postingId: ids["Backend Engineer"],
      analysisId: expect.any(String),
      company: "Co",
    });
  });

  it("filters by country and status", async () => {
    const nl = await searchPostings({
      workspaceId: ws,
      query: "payments banking",
      embedder: topicEmbedder,
      filters: { country: "nl" },
    });
    expect(titles(nl).sort()).toEqual([
      "Backend Engineer",
      "Frontend Engineer",
    ]);

    const applied = await searchPostings({
      workspaceId: ws,
      query: "payments banking",
      embedder: topicEmbedder,
      filters: { status: ["applied"] },
    });
    expect(titles(applied)).toEqual(["Frontend Engineer"]);
  });

  it("falls back to keywords when the query cannot be embedded", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const broken: Embedder = {
      id: "test:topics",
      embed: async () => {
        throw new Error("Ollama is down");
      },
    };
    const r = await searchPostings({
      workspaceId: ws,
      query: "Terraform",
      embedder: broken,
    });
    expect(r.mode).toBe("keyword");
    expect(titles(r)).toEqual(["Platform Engineer"]);
  });

  it("ignores chunks embedded by another model", async () => {
    const otherModel = { ...topicEmbedder, id: "other:model" };
    const r = await searchPostings({
      workspaceId: ws,
      query: "help with moving abroad",
      embedder: otherModel,
    });
    expect(r.hits).toEqual([]);
  });

  it("returns nothing for an empty query", async () => {
    expect(await searchPostings({ workspaceId: ws, query: "   " })).toEqual({
      mode: "keyword",
      hits: [],
    });
  });
});

describe("workspace isolation", () => {
  it("never returns another workspace's postings, by keyword or vector", async () => {
    for (const query of ["Kubernetes", "relocation", "Secret"]) {
      const r = await searchPostings({
        workspaceId: ws,
        query,
        embedder: topicEmbedder,
        limit: 10,
      });
      expect(titles(r)).not.toContain("Secret Kubernetes Job");
    }
  });

  it("finds the other workspace's posting only from that workspace", async () => {
    const r = await searchPostings({
      workspaceId: other,
      query: "Kubernetes",
      embedder: topicEmbedder,
    });
    expect(titles(r)).toEqual(["Secret Kubernetes Job"]);
  });
});

describe("distinctiveWords", () => {
  it("drops words most chunks share, keeps rare ones and the rarest of common ones", async () => {
    const [{ id: busy }] = await db.insert(workspaces).values({}).returning();
    await addPosting(
      busy,
      "Elixir Engineer",
      [
        "Experience with Elixir",
        "Experience with Phoenix",
        "Experience with PostgreSQL",
        "Experience with Docker",
        "Experience with AWS",
        "Experience with Kafka",
        "Experience with Redis",
      ],
      "",
    );
    expect(await distinctiveWords(busy, "experience with Elixir")).toEqual([
      "elixir",
    ]);
    // Every present word is common: the rarest one still searches.
    expect(await distinctiveWords(busy, "experience")).toEqual(["experi"]);
    // Words not in the workspace match nothing and are left out.
    expect(await distinctiveWords(busy, "Haskell")).toEqual([]);
  });

  it("keeps every word in a small workspace", async () => {
    expect((await distinctiveWords(ws, "Kubernetes Terraform")).sort()).toEqual(
      ["kubernet", "terraform"],
    );
  });
});
