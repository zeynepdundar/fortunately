/**
 * Indexing on a real Postgres (PGlite with pgvector) with the app's migrations; only
 * the embedding model is fake.
 */
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite-pgvector";
import { asc, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";
import {
  EMBEDDING_DIMENSIONS,
  analyses,
  postingChunks,
  postings,
  requirements,
  workspaces,
} from "@/db/schema";
import type { Embedder } from "@/lib/ai/embedding";

const db = drizzle(new PGlite({ extensions: { vector } }), { schema });

vi.mock("server-only", () => ({}));
vi.mock("@/db", () => ({ isDbEnabled: () => true, getDb: () => db }));

const { indexAnalysis } = await import("./index-posting");
const { listAnalysesToIndex, listChunksToEmbed } =
  await import("@/lib/persistence/chunks");

const POSTING = `About us
We build payment tools for small shops across Europe.

What we offer
- Relocation support to Berlin
- Four-day work week`;

const fakeEmbedder = (id = "test:model"): Embedder => ({
  id,
  embed: vi.fn(async (values: string[]) =>
    values.map(() => Array.from({ length: EMBEDDING_DIMENSIONS }, () => 0.5)),
  ),
});

let workspaceId: string;
let postingId: string;

/** Each analysis a second after the last, so "latest" never depends on a tie. */
let clock = Date.parse("2026-01-01T00:00:00Z");

async function finishedAnalysis(reqs: string[]) {
  const [analysis] = await db
    .insert(analyses)
    .values({
      postingId,
      provider: "ollama",
      model: "m",
      promptVersion: "v",
      status: "done",
      createdAt: new Date((clock += 1000)),
    })
    .returning();
  if (reqs.length) {
    await db.insert(requirements).values(
      reqs.map((text, position) => ({
        analysisId: analysis.id,
        position,
        text,
        kind: "must" as const,
        category: "technology" as const,
      })),
    );
  }
  return analysis.id;
}

const chunksOf = () =>
  db
    .select()
    .from(postingChunks)
    .where(eq(postingChunks.postingId, postingId))
    .orderBy(asc(postingChunks.position));

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "drizzle" });
  [{ id: workspaceId }] = await db.insert(workspaces).values({}).returning();
});

beforeEach(async () => {
  await db.delete(postings);
  [{ id: postingId }] = await db
    .insert(postings)
    .values({ workspaceId, rawText: POSTING, contentHash: crypto.randomUUID() })
    .returning();
});

describe("indexAnalysis", () => {
  it("stores requirement and section chunks with their embeddings", async () => {
    const analysisId = await finishedAnalysis(["React", "TypeScript"]);
    const embedder = fakeEmbedder();

    const result = await indexAnalysis(analysisId, embedder);

    expect(result).toEqual({ status: "indexed", chunks: 3, embedded: true });
    const rows = await chunksOf();
    // The two short paragraphs fit in one section.
    expect(rows.map((r) => [r.kind, r.text])).toEqual([
      ["requirement", "React"],
      ["requirement", "TypeScript"],
      [
        "section",
        "About us\nWe build payment tools for small shops across Europe.\nWhat we offer\nRelocation support to Berlin\nFour-day work week",
      ],
    ]);
    expect(rows.every((r) => r.workspaceId === workspaceId)).toBe(true);
    expect(rows.every((r) => r.embeddingModel === "test:model@ctx1")).toBe(
      true,
    );
    expect(rows[0].embedding).toHaveLength(EMBEDDING_DIMENSIONS);
    expect(rows[0].requirementId).not.toBeNull();
    expect(embedder.embed).toHaveBeenCalledWith(expect.any(Array), "document");
  });

  it("stores the chunks for keyword search when embedding fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const analysisId = await finishedAnalysis(["React"]);
    const embedder = fakeEmbedder();
    vi.mocked(embedder.embed).mockRejectedValueOnce(new Error("no model"));

    const result = await indexAnalysis(analysisId, embedder);

    expect(result).toMatchObject({ status: "indexed", embedded: false });
    const rows = await chunksOf();
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r.embedding === null)).toBe(true);
  });

  it("stores keyword-only chunks without an embedder (Anthropic)", async () => {
    const analysisId = await finishedAnalysis(["React"]);
    expect(await indexAnalysis(analysisId, null)).toMatchObject({
      embedded: false,
    });
    expect((await chunksOf())[0].embeddingModel).toBeNull();
  });

  it("replaces the posting's chunks when it is analysed again", async () => {
    await indexAnalysis(await finishedAnalysis(["React"]), null);
    const second = await finishedAnalysis(["Vue"]);
    await indexAnalysis(second, null);

    const rows = await chunksOf();
    expect(rows.every((r) => r.analysisId === second)).toBe(true);
    expect(rows[0].text).toBe("Vue");
  });

  it("skips an analysis that is not finished", async () => {
    const [running] = await db
      .insert(analyses)
      .values({ postingId, provider: "o", model: "m", promptVersion: "v" })
      .returning();
    expect(await indexAnalysis(running.id, null)).toEqual({
      status: "not_found",
    });
  });
});

describe("backfill queries", () => {
  it("lists the latest analysis of postings not yet indexed", async () => {
    await finishedAnalysis(["React"]);
    const latest = await finishedAnalysis(["Vue"]);
    expect(await listAnalysesToIndex()).toEqual([latest]);

    await indexAnalysis(latest, null);
    expect(await listAnalysesToIndex()).toEqual([]);
  });

  it("lists chunks with no embedding or another model's", async () => {
    await indexAnalysis(
      await finishedAnalysis(["React"]),
      fakeEmbedder("old:model"),
    );
    const all = await chunksOf();
    expect(await listChunksToEmbed("old:model@ctx1", 100)).toEqual([]);
    expect(await listChunksToEmbed("new:model", 100)).toHaveLength(all.length);
  });
});
