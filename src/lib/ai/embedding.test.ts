import { MockEmbeddingModelV4 } from "ai/test";
import { describe, expect, it } from "vitest";
import { EMBEDDING_DIMENSIONS } from "@/db/schema";
import { EmbeddingDimensionError, getEmbedder } from "./embedding";

/** A mock model that records what it was sent and returns vectors of a given size. */
function mockModel(size = EMBEDDING_DIMENSIONS) {
  return new MockEmbeddingModelV4({
    doEmbed: async ({ values }) => ({
      embeddings: values.map(() => Array.from({ length: size }, () => 0.1)),
      warnings: [],
    }),
  });
}

describe("getEmbedder", () => {
  it("has no embedder for Anthropic, which has no embedding API", () => {
    expect(getEmbedder({ provider: "anthropic", apiKey: "k" })).toBeNull();
  });

  it("names the model it embeds with", () => {
    expect(getEmbedder({ provider: "ollama" })?.id).toBe(
      "ollama:nomic-embed-text",
    );
    expect(getEmbedder({ provider: "openai", apiKey: "k" })?.id).toBe(
      "openai:text-embedding-3-small",
    );
  });

  it("adds nomic's task prefixes for documents and queries", async () => {
    const model = mockModel();
    const embedder = getEmbedder({ provider: "ollama", model })!;
    await embedder.embed(["React"], "document");
    await embedder.embed(["frontend jobs"], "query");
    expect(model.doEmbedCalls.map((c) => c.values)).toEqual([
      ["search_document: React"],
      ["search_query: frontend jobs"],
    ]);
  });

  it("asks OpenAI for 768 dimensions and sends the text unchanged", async () => {
    const model = mockModel();
    const embedder = getEmbedder({ provider: "openai", apiKey: "k", model })!;
    const [vector] = await embedder.embed(["React"], "query");
    expect(vector).toHaveLength(EMBEDDING_DIMENSIONS);
    expect(model.doEmbedCalls[0].values).toEqual(["React"]);
    expect(model.doEmbedCalls[0].dimensions).toBe(EMBEDDING_DIMENSIONS);
  });

  it("refuses vectors of another size instead of storing them", async () => {
    const embedder = getEmbedder({
      provider: "ollama",
      model: mockModel(1024),
    })!;
    await expect(embedder.embed(["React"], "document")).rejects.toThrow(
      EmbeddingDimensionError,
    );
  });

  it("does not call the model for an empty list", async () => {
    const model = mockModel();
    const embedder = getEmbedder({ provider: "ollama", model })!;
    expect(await embedder.embed([], "document")).toEqual([]);
    expect(model.doEmbedCalls).toHaveLength(0);
  });
});
