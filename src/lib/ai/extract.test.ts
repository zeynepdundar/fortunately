import { simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, it } from "vitest";
import { EXTRACTION_INSTRUCTIONS, streamExtraction } from "./extract";

const facts = {
  title: "Senior Frontend Engineer",
  company: "Lumora Pay",
  country: null,
  city: null,
  workMode: "remote",
  relocation: "not_stated",
} as const;

const must = [
  {
    text: "5+ years of frontend experience",
    category: "experience",
    skills: [],
    anyOf: false,
    minYears: 5,
  },
  {
    text: "Strong React skills",
    category: "technology",
    skills: ["react"],
    anyOf: false,
    minYears: null,
  },
];
const nice = [
  {
    text: "GraphQL",
    category: "technology",
    skills: ["graphql"],
    anyOf: false,
    minYears: null,
  },
];

/** What the model writes: two lists. */
const modelOutput = { facts, mustHave: must, niceToHave: nice };
const empty = JSON.stringify({ facts, mustHave: [], niceToHave: [] });

/** A mock model that streams the JSON in small chunks, like a real provider. */
function mockModel(json: string) {
  const deltas = json.match(/[\s\S]{1,24}/g) ?? [];
  return new MockLanguageModelV4({
    doStream: async () => ({
      stream: simulateReadableStream({
        chunks: [
          { type: "text-start", id: "t1" },
          ...deltas.map((delta) => ({
            type: "text-delta" as const,
            id: "t1",
            delta,
          })),
          { type: "text-end", id: "t1" },
          {
            type: "finish",
            finishReason: { unified: "stop", raw: undefined },
            usage: {
              inputTokens: {
                total: 120,
                noCache: 120,
                cacheRead: undefined,
                cacheWrite: undefined,
              },
              outputTokens: { total: 80, text: 80, reasoning: undefined },
            },
          },
        ],
      }),
    }),
  });
}

describe("streamExtraction", () => {
  it("streams partial objects and hands one requirement list to onComplete", async () => {
    const model = mockModel(JSON.stringify(modelOutput));
    let completed: unknown;
    const result = streamExtraction({
      model,
      posting: "Senior Frontend Engineer ...",
      onComplete: ({ output }) => {
        completed = output;
      },
    });

    const partialCounts: number[] = [];
    for await (const partial of result.partialOutputStream) {
      partialCounts.push(
        (partial.mustHave?.length ?? 0) + (partial.niceToHave?.length ?? 0),
      );
    }
    await result.output;

    expect(partialCounts.length).toBeGreaterThan(1);
    expect(partialCounts.at(-1)).toBe(3);
    expect(completed).toEqual({
      facts,
      requirements: [
        { ...must[0], kind: "must" },
        { ...must[1], kind: "must" },
        { ...nice[0], kind: "nice" },
      ],
    });
  });

  it("sends the instructions and wraps the posting", async () => {
    const model = mockModel(empty);
    const result = streamExtraction({ model, posting: "POSTING BODY" });
    await result.output;

    const call = model.doStreamCalls[0];
    const text = JSON.stringify(call.prompt);
    expect(text).toContain(
      JSON.stringify(EXTRACTION_INSTRUCTIONS).slice(1, 60),
    );
    expect(text).toContain("<posting>\\nPOSTING BODY\\n</posting>");
  });

  it("turns thinking off only when asked", async () => {
    const off = mockModel(empty);
    await streamExtraction({
      model: off,
      posting: "BODY",
      disableThinking: true,
    }).output;
    expect(JSON.stringify(off.doStreamCalls[0].prompt)).toContain(
      "/no_think\\nJob posting",
    );
    expect(off.doStreamCalls[0].providerOptions).toEqual({
      ollama: { reasoningEffort: "none" },
    });

    const on = mockModel(empty);
    await streamExtraction({ model: on, posting: "BODY" }).output;
    expect(JSON.stringify(on.doStreamCalls[0].prompt)).not.toContain(
      "/no_think",
    );
    expect(on.doStreamCalls[0].providerOptions?.ollama).toBeUndefined();
  });
});
