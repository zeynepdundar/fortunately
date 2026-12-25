import { afterEach, describe, expect, it, vi } from "vitest";
import type { MatchContext } from "@/lib/persistence/matches";

const ready: MatchContext = {
  status: "ready",
  requirementIds: ["r0", "r1", "r2"],
  requirements: ["React", "Go", "Kubernetes"].map((text) => ({
    text,
    kind: "must" as const,
    category: "technology" as const,
    skills: [text.toLowerCase()],
    anyOf: false,
    minYears: null,
  })),
  cv: { id: "cv-1", lines: [{ n: 1, text: "Built apps in React" }] },
};

// The model cites a line that does not exist for Go and skips Kubernetes.
const modelMatches = [
  {
    requirementIndex: 0,
    verdict: "met",
    evidenceLines: [1],
    rationale: "React.",
  },
  { requirementIndex: 1, verdict: "met", evidenceLines: [7], rationale: "Go." },
];

vi.mock("@/lib/persistence/matches", () => ({
  waitForMatchContext: vi.fn(async () => ready),
  saveMatches: vi.fn(async () => {}),
}));
vi.mock("@/lib/ai/match", () => ({
  streamMatches: vi.fn(() => ({
    partialOutputStream: (async function* () {
      yield { matches: modelMatches };
    })(),
    output: Promise.resolve({ matches: modelMatches }),
  })),
}));

const { matchAndSave } = await import("./match");
const { waitForMatchContext, saveMatches } =
  await import("@/lib/persistence/matches");
const { streamMatches } = await import("@/lib/ai/match");

const input = {
  model: "mock-model" as never,
  analysisId: "a-1",
  workspaceId: "ws-1",
  today: "2026-12-18",
};

afterEach(() => vi.clearAllMocks());

describe("matchAndSave", () => {
  it("returns checked matches with the cited CV text and saves them", async () => {
    const result = await matchAndSave(input);
    if (result.status !== "ready") throw new Error(result.status);

    expect(result.matches.map((m) => m.verdict)).toEqual([
      "met",
      "missing",
      "missing",
    ]);
    expect(result.matches[0].evidence).toEqual([
      { n: 1, text: "Built apps in React" },
    ]);
    // An invented line is never shown as evidence.
    expect(result.matches[1]).toMatchObject({ verified: false, evidence: [] });
    expect(saveMatches).toHaveBeenCalledWith(
      "a-1",
      "cv-1",
      ["r0", "r1", "r2"],
      result.matches,
    );
  });

  it("only reads the caller's workspace", async () => {
    await matchAndSave(input);
    expect(waitForMatchContext).toHaveBeenCalledWith("a-1", "ws-1");
  });

  it("says why an analysis cannot be matched, without calling the model", async () => {
    vi.mocked(waitForMatchContext).mockResolvedValueOnce({ status: "no_cv" });

    expect(await matchAndSave(input)).toEqual({ status: "no_cv" });
    expect(streamMatches).not.toHaveBeenCalled();
  });

  it("still returns the matches when saving fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(saveMatches).mockRejectedValueOnce(new Error("db down"));

    const result = await matchAndSave(input);
    expect(result.status === "ready" && result.matches).toHaveLength(3);
  });
});
