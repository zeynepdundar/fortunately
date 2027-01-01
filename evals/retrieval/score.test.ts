import { describe, expect, it } from "vitest";
import { loadCases } from "../cases";
import {
  loadQueries,
  recallAtK,
  reciprocalRank,
  scoreQuery,
  summarize,
} from "./score";

describe("retrieval metrics", () => {
  it("counts relevant postings in the top k, out of what fits", () => {
    expect(recallAtK(["a", "x", "b"], ["a", "b"], 5)).toBe(1);
    expect(recallAtK(["x", "a"], ["a", "b"], 5)).toBe(0.5);
    expect(recallAtK(["a", "b", "c", "x", "y"], list(9), 5)).toBe(0.6);
    expect(recallAtK(["x", "a"], ["a"], 1)).toBe(0);
    expect(recallAtK([], [], 5)).toBeNull();
  });

  it("scores the rank of the first relevant posting", () => {
    expect(reciprocalRank(["a"], ["a"])).toBe(1);
    expect(reciprocalRank(["x", "y", "a"], ["a"])).toBeCloseTo(1 / 3);
    expect(reciprocalRank(["x"], ["a"])).toBe(0);
  });

  it("summarises by query type and counts empty answers to unanswerable queries", () => {
    const s = summarize([
      scoreQuery({ id: "1", type: "exact", query: "q", relevant: ["a"] }, [
        "a",
      ]),
      scoreQuery({ id: "2", type: "meaning", query: "q", relevant: ["a"] }, [
        "x",
        "a",
      ]),
      scoreQuery({ id: "3", type: "none", query: "q", relevant: [] }, []),
      scoreQuery({ id: "4", type: "none", query: "q", relevant: [] }, ["x"]),
    ]);
    expect(s.recall).toBe(1);
    expect(s.mrr).toBe(0.75);
    expect(s.byType.meaning).toEqual({ recall: 1, mrr: 0.5 });
    expect(s.noneEmpty).toBe(0.5);
  });
});

describe("labelled queries", () => {
  const queries = loadQueries();
  const caseNumbers = new Set(loadCases().map((c) => c.id.slice(0, 2)));

  it("have unique ids", () => {
    expect(new Set(queries.map((q) => q.id)).size).toBe(queries.length);
  });

  it("point only at postings that exist", () => {
    for (const q of queries) {
      for (const r of q.relevant) expect(caseNumbers).toContain(r);
    }
  });

  it("have relevant postings unless nothing should match", () => {
    for (const q of queries) {
      expect(q.relevant.length === 0).toBe(q.type === "none");
    }
  });
});

function list(n: number) {
  return Array.from({ length: n }, (_, i) => String.fromCharCode(97 + i));
}
