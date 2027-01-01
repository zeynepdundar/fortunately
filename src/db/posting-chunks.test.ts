/**
 * The posting_chunks migration on a real Postgres (PGlite with pgvector): the vector and
 * keyword columns work, and chunks go when their posting goes.
 */
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite-pgvector";
import { cosineDistance, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it } from "vitest";
import * as schema from "./schema";
import {
  EMBEDDING_DIMENSIONS,
  analyses,
  postingChunks,
  postings,
  workspaces,
} from "./schema";

const db = drizzle(new PGlite({ extensions: { vector } }), { schema });

/** A unit vector along one axis, so distances are easy to reason about. */
const axis = (i: number) =>
  Array.from({ length: EMBEDDING_DIMENSIONS }, (_, j) => (j === i ? 1 : 0));

let postingId: string;

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "drizzle" });
  const [ws] = await db.insert(workspaces).values({}).returning();
  const [posting] = await db
    .insert(postings)
    .values({ workspaceId: ws.id, rawText: "…", contentHash: "h" })
    .returning();
  postingId = posting.id;
  const [analysis] = await db
    .insert(analyses)
    .values({
      postingId,
      provider: "ollama",
      model: "m",
      promptVersion: "v",
    })
    .returning();
  await db.insert(postingChunks).values([
    {
      workspaceId: ws.id,
      postingId,
      analysisId: analysis.id,
      kind: "requirement",
      position: 0,
      text: "Experience running Kubernetes clusters",
      embedding: axis(0),
      embeddingModel: "test",
    },
    {
      workspaceId: ws.id,
      postingId,
      analysisId: analysis.id,
      kind: "requirement",
      position: 1,
      text: "Builds React applications",
      embedding: axis(1),
      embeddingModel: "test",
    },
    {
      workspaceId: ws.id,
      postingId,
      analysisId: analysis.id,
      kind: "section",
      position: 2,
      text: "We offer relocation support to Berlin",
      embedding: null,
      embeddingModel: null,
    },
  ]);
});

describe("posting_chunks", () => {
  it("orders chunks by cosine distance to a query vector", async () => {
    const rows = await db
      .select({
        text: postingChunks.text,
        distance: cosineDistance(postingChunks.embedding, axis(1)),
      })
      .from(postingChunks)
      .where(sql`${postingChunks.embedding} is not null`)
      .orderBy(cosineDistance(postingChunks.embedding, axis(1)));
    expect(rows.map((r) => r.text)).toEqual([
      "Builds React applications",
      "Experience running Kubernetes clusters",
    ]);
    expect(rows[0].distance).toBeCloseTo(0);
  });

  it("finds keyword matches through the generated tsvector, stemmed", async () => {
    const rows = await db
      .select({ text: postingChunks.text })
      .from(postingChunks)
      .where(
        sql`${postingChunks.tsv} @@ websearch_to_tsquery('english', 'relocating cluster')`,
      );
    expect(rows).toEqual([]);
    const one = await db
      .select({ text: postingChunks.text })
      .from(postingChunks)
      .where(
        sql`${postingChunks.tsv} @@ websearch_to_tsquery('english', 'relocation')`,
      );
    expect(one.map((r) => r.text)).toEqual([
      "We offer relocation support to Berlin",
    ]);
  });

  it("keeps a chunk without an embedding searchable by keyword", async () => {
    const [chunk] = await db
      .select()
      .from(postingChunks)
      .where(eq(postingChunks.kind, "section"));
    expect(chunk.embedding).toBeNull();
    expect(chunk.tsv).toBeTruthy();
  });

  it("rejects an embedding with the wrong number of dimensions", async () => {
    const [analysis] = await db.select().from(analyses);
    await expect(
      db.insert(postingChunks).values({
        postingId,
        analysisId: analysis.id,
        kind: "requirement",
        position: 9,
        text: "x",
        embedding: [1, 0, 0],
      }),
    ).rejects.toThrow();
  });

  it("deletes the chunks with their posting", async () => {
    await db.delete(postings).where(eq(postings.id, postingId));
    const left = await db.select().from(postingChunks);
    expect(left).toEqual([]);
  });
});
