import { describe, expect, it } from "vitest";
import { chunkPosting, splitSections } from "./chunk";

describe("chunkPosting", () => {
  it("makes one chunk per requirement, then sections after them", () => {
    const chunks = chunkPosting({
      requirements: [
        { id: "r1", text: "5+ years of React" },
        { id: "r2", text: "  Experience with   GraphQL " },
      ],
      postingText:
        "About the role\nYou will build the checkout of a payments product used across Europe.",
    });
    expect(chunks).toEqual([
      {
        kind: "requirement",
        position: 0,
        text: "5+ years of React",
        requirementId: "r1",
      },
      {
        kind: "requirement",
        position: 1,
        text: "Experience with GraphQL",
        requirementId: "r2",
      },
      {
        kind: "section",
        position: 2,
        text: "About the role\nYou will build the checkout of a payments product used across Europe.",
        requirementId: null,
      },
    ]);
  });

  it("skips empty requirements without leaving gaps in positions", () => {
    const chunks = chunkPosting({
      requirements: [
        { id: "r1", text: " " },
        { id: "r2", text: "Go" },
      ],
      postingText: "",
    });
    expect(chunks.map((c) => [c.position, c.text])).toEqual([[0, "Go"]]);
  });
});

describe("splitSections", () => {
  it("keeps a heading with the list under it and drops bullets", () => {
    const text = `What we offer:
- Relocation support to Berlin
- 30 days of paid holiday`;
    expect(splitSections(text)).toEqual([
      "What we offer:\nRelocation support to Berlin\n30 days of paid holiday",
    ]);
  });

  it("joins a lone heading onto the paragraph after it", () => {
    const body = "We build tools that help small shops sell online. ".repeat(4);
    const [first] = splitSections(`Benefits\n\n${body}`);
    expect(first.startsWith("Benefits\nWe build tools")).toBe(true);
  });

  it("keeps every section within the target size", () => {
    const long = "This sentence is about our engineering culture. ".repeat(60);
    const sections = splitSections(`${long}\n\n${long}`, 300);
    expect(sections.length).toBeGreaterThan(4);
    for (const s of sections) expect(s.length).toBeLessThanOrEqual(300);
  });

  it("cuts a sentence with no punctuation at a space", () => {
    const words = Array.from({ length: 200 }, (_, i) => `word${i}`).join(" ");
    for (const s of splitSections(words, 100)) {
      expect(s.length).toBeLessThanOrEqual(100);
      expect(s).not.toMatch(/^\s|\s$/);
    }
  });

  it("loses no words", () => {
    const text = `Senior Engineer\n\nYou will own our design system. You will mentor others.\n- TypeScript\n- Accessibility\n\nApply now`;
    const words = (s: string) => s.split(/\s+/).filter(Boolean);
    expect(words(splitSections(text).join(" "))).toEqual(
      words(text.replace(/^- /gm, "")),
    );
  });
});
