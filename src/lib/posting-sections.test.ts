import { describe, expect, it } from "vitest";
import { requirementSections, sectionHint } from "./posting-sections";

describe("requirementSections", () => {
  it("counts bullets under markdown, bold and colon headings", () => {
    const posting = [
      "## Requirements",
      "- TypeScript",
      "",
      "## Nice to have",
      "",
      "- Vue.js.",
      "- Docker.",
      "",
      "**Bonus points**",
      "1. GraphQL",
      "Preferred:",
      "* Kotlin",
      "## What we offer",
      "- Equity",
    ].join("\n");
    expect(requirementSections(posting)).toEqual({
      must: [{ heading: "Requirements", lines: 1 }],
      nice: [
        { heading: "Nice to have", lines: 2 },
        { heading: "Bonus points", lines: 1 },
        { heading: "Preferred", lines: 1 },
      ],
    });
  });

  it("recognises the must-have headings used in the eval cases", () => {
    const headings = [
      "What you bring",
      "You have",
      "Must-haves",
      "Your profile",
      "About you",
      "What you'll need",
      "What we're looking for",
      "**What we need from you**",
    ];
    for (const heading of headings) {
      const line = heading.startsWith("**") ? heading : `## ${heading}`;
      expect(requirementSections(`${line}\n- Go`).must).toHaveLength(1);
    }
  });

  it("files preferred qualifications under nice, not must", () => {
    expect(requirementSections("## Preferred qualifications\n- Rust")).toEqual({
      must: [],
      nice: [{ heading: "Preferred qualifications", lines: 1 }],
    });
  });

  it("treats Extra points as nice-to-have", () => {
    expect(requirementSections("## Extra points\n- Svelte").nice).toEqual([
      { heading: "Extra points", lines: 1 },
    ]);
  });

  it("treats a Plus heading as nice-to-have", () => {
    expect(requirementSections("## Plus\n- Docker").nice).toEqual([
      { heading: "Plus", lines: 1 },
    ]);
  });

  it("ignores duties, offers and empty sections", () => {
    expect(
      requirementSections("## What you will do\n- Ship\n## Requirements\n"),
    ).toEqual({ must: [], nice: [] });
  });
});

describe("sectionHint", () => {
  it("is empty when no section is found", () => {
    expect(sectionHint("We build things.")).toBe("");
  });

  it("names the must-have sections", () => {
    expect(sectionHint("## What you bring\n- React\n- TypeScript")).toBe(
      'This posting has must-have sections: "What you bring" (2 lines). Return every one of those lines as its own entry in mustHave.',
    );
  });

  it("writes one sentence per kind, must first", () => {
    expect(
      sectionHint("## Requirements\n- Go\n## Bonus\n- Dutch\n- Legal domain"),
    ).toBe(
      [
        'This posting has must-have sections: "Requirements" (1 line). Return every one of those lines as its own entry in mustHave.',
        'This posting has nice-to-have sections: "Bonus" (2 lines). Return every one of those lines as its own entry in niceToHave.',
      ].join("\n"),
    );
  });
});
