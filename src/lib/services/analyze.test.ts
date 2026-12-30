import { afterEach, describe, expect, it, vi } from "vitest";
import type { ExtractionResult } from "@/lib/ai/extract";

const posting = "Senior Frontend Engineer. Requirements: 5+ years of React.";

const output: ExtractionResult["output"] = {
  facts: {
    title: "Senior Frontend Engineer",
    company: null,
    country: null,
    city: null,
    workMode: null,
    relocation: "not_stated",
  },
  requirements: [
    {
      text: "5+ years of React",
      kind: "must",
      category: "technology",
      skills: ["reactjs"],
      anyOf: false,
      minYears: 5,
    },
  ],
};

type Callbacks = {
  onComplete?: (r: ExtractionResult) => Promise<void>;
  onFailure?: () => Promise<void>;
};
let outcome: "complete" | "fail" | "complete-then-fail" = "complete";

vi.mock("@/lib/ai/extract", () => ({
  EXTRACTION_PROMPT_VERSION: "test-v",
  streamExtraction: vi.fn((cb: Callbacks) => ({
    stream: new ReadableStream(),
    consumeStream: async () => {
      if (outcome === "fail") return cb.onFailure?.();
      await cb.onComplete?.({ output, inputTokens: 10, outputTokens: 5 });
      if (outcome === "complete-then-fail") await cb.onFailure?.();
    },
  })),
}));
vi.mock("@/lib/persistence/analyses", () => ({
  startAnalysis: vi.fn(async () => "analysis-1"),
  finishAnalysis: vi.fn(async () => {}),
  failAnalysis: vi.fn(async () => {}),
}));

vi.mock("./index-posting", () => ({
  indexAnalysis: vi.fn(async () => ({
    status: "indexed",
    chunks: 1,
    embedded: true,
  })),
}));

const { extractAndSave } = await import("./analyze");
const { indexAnalysis } = await import("./index-posting");
const { startAnalysis, finishAnalysis, failAnalysis } =
  await import("@/lib/persistence/analyses");

const input = (resolveWorkspaceId: () => Promise<string | null>) => ({
  model: "mock-model" as never,
  posting,
  provider: "ollama",
  modelId: "qwen3:8b",
  resolveWorkspaceId,
});

afterEach(() => {
  vi.clearAllMocks();
  outcome = "complete";
});

describe("extractAndSave", () => {
  it("saves the cleaned extraction in the workspace and returns it", async () => {
    const result = await extractAndSave(input(async () => "ws-1"));

    expect(startAnalysis).toHaveBeenCalledWith(
      expect.objectContaining({ workspaceId: "ws-1", promptVersion: "test-v" }),
    );
    expect(result.analysisId).toBe("analysis-1");
    // Cleaned: skill aliases are resolved.
    expect(result.extraction?.requirements[0].skills).toEqual(["react"]);
    expect(finishAnalysis).toHaveBeenCalledWith(
      "analysis-1",
      expect.objectContaining({ tokensIn: 10, tokensOut: 5 }),
    );
  });

  it("extracts without saving when there is no workspace", async () => {
    const result = await extractAndSave(input(async () => null));

    expect(startAnalysis).not.toHaveBeenCalled();
    expect(finishAnalysis).not.toHaveBeenCalled();
    expect(result).toMatchObject({ analysisId: null });
    expect(result.extraction?.requirements).toHaveLength(1);
  });

  it("still extracts when the workspace cannot be resolved", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const result = await extractAndSave(
      input(async () => {
        throw new Error("db down");
      }),
    );

    expect(result.analysisId).toBeNull();
    expect(result.extraction).not.toBeNull();
  });

  it("marks the analysis failed when the model gives no output", async () => {
    outcome = "fail";
    const result = await extractAndSave(input(async () => "ws-1"));

    expect(result.extraction).toBeNull();
    expect(failAnalysis).toHaveBeenCalledWith("analysis-1", expect.any(Number));
    expect(finishAnalysis).not.toHaveBeenCalled();
  });

  it("saves only the first outcome of a run", async () => {
    outcome = "complete-then-fail";
    await extractAndSave(input(async () => "ws-1"));

    expect(finishAnalysis).toHaveBeenCalledTimes(1);
    expect(failAnalysis).not.toHaveBeenCalled();
  });

  it("indexes the saved posting for search with the given embedder", async () => {
    const embedder = { id: "ollama:nomic-embed-text", embed: vi.fn() };
    await extractAndSave({ ...input(async () => "ws-1"), embedder });

    expect(indexAnalysis).toHaveBeenCalledWith("analysis-1", embedder);
    expect(vi.mocked(finishAnalysis).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(indexAnalysis).mock.invocationCallOrder[0],
    );
  });

  it("keeps the extraction when indexing fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(indexAnalysis).mockRejectedValueOnce(new Error("db down"));
    const result = await extractAndSave(input(async () => "ws-1"));

    expect(result.extraction).not.toBeNull();
    expect(finishAnalysis).toHaveBeenCalledTimes(1);
  });

  it("does not index when nothing was saved", async () => {
    await extractAndSave(input(async () => null));
    expect(indexAnalysis).not.toHaveBeenCalled();
  });
});
