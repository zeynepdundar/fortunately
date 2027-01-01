import { describe, expect, it } from "vitest";
import { fuse, groupByPosting, RRF_K } from "./fuse";

const c = (id: string, postingId = "p") => ({ id, postingId });

describe("fuse", () => {
  it("ranks a chunk both retrievers found above one found by either alone", () => {
    const fused = fuse({
      keyword: [c("a"), c("both")],
      vector: [c("b"), c("both")],
    });
    expect(fused[0].id).toBe("both");
    expect(fused[0].foundBy).toEqual(["keyword", "vector"]);
    expect(fused[0].score).toBeCloseTo(2 / (RRF_K + 2));
  });

  it("scores by rank, not by the retrievers' own scores", () => {
    const fused = fuse({ keyword: [c("first"), c("second")] });
    expect(fused.map((f) => [f.id, f.score])).toEqual([
      ["first", 1 / (RRF_K + 1)],
      ["second", 1 / (RRF_K + 2)],
    ]);
  });

  it("works with one list only (keyword-only search)", () => {
    expect(fuse({ keyword: [c("a")], vector: [] }).map((f) => f.id)).toEqual([
      "a",
    ]);
  });
});

describe("groupByPosting", () => {
  const chunks = [
    { id: "1", postingId: "A", score: 0.9 },
    { id: "2", postingId: "B", score: 0.8 },
    { id: "3", postingId: "A", score: 0.7 },
    { id: "4", postingId: "A", score: 0.6 },
    { id: "5", postingId: "C", score: 0.5 },
  ];

  it("ranks postings by their best chunk and keeps their best chunks", () => {
    const hits = groupByPosting(chunks, { postings: 5, chunksPerPosting: 2 });
    expect(hits.map((h) => [h.postingId, h.chunks.map((x) => x.id)])).toEqual([
      ["A", ["1", "3"]],
      ["B", ["2"]],
      ["C", ["5"]],
    ]);
    expect(hits[0].score).toBe(0.9);
  });

  it("stops at the posting limit", () => {
    const hits = groupByPosting(chunks, { postings: 2, chunksPerPosting: 3 });
    expect(hits.map((h) => h.postingId)).toEqual(["A", "B"]);
    expect(hits[0].chunks).toHaveLength(3);
  });
});
