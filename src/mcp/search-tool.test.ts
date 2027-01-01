import { describe, expect, it, vi } from "vitest";
import type { SearchResult } from "@/lib/services/search-postings";

vi.mock("server-only", () => ({}));

const { describeResults, KEYWORD_ONLY, SEARCH_GUIDANCE } =
  await import("./search-tool");

const hit = (title: string, text: string) => ({
  postingId: `p-${title}`,
  analysisId: `a-${title}`,
  title,
  company: "Acme",
  country: "DE",
  status: "new",
  score: 0.03,
  chunks: [
    {
      id: `c-${title}`,
      kind: "section" as const,
      text,
      score: 0.03,
      foundBy: ["keyword" as const],
    },
  ],
});

describe("describeResults", () => {
  it("lists postings with their uri and passages, then how to use them", () => {
    const result: SearchResult = {
      mode: "hybrid",
      hits: [
        hit("Platform Engineer", "What we offer\nRelocation to Berlin."),
        hit("Designer", "We cannot offer relocation."),
      ],
    };
    const text = describeResults("relocation", result);
    expect(text).toContain(
      "1. Platform Engineer · Acme (new) fortunately://analyses/a-Platform Engineer\n   [c-Platform Engineer] What we offer / Relocation to Berlin.",
    );
    expect(text).toContain("2. Designer · Acme");
    expect(text).toContain(SEARCH_GUIDANCE);
    expect(SEARCH_GUIDANCE).toMatch(/opposite/);
    expect(text).not.toContain(KEYWORD_ONLY);
  });

  it("says when search ran on keywords only", () => {
    const text = describeResults("x", {
      mode: "keyword",
      hits: [hit("A", "x")],
    });
    expect(text.endsWith(KEYWORD_ONLY)).toBe(true);
  });

  it("says plainly when nothing matches", () => {
    expect(describeResults("Rails", { mode: "hybrid", hits: [] })).toBe(
      'No saved posting matches "Rails".',
    );
  });
});
