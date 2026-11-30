import { describe, expect, it } from "vitest";
import { namesAnySkill, namesSkill } from "./evidence";

describe("namesSkill", () => {
  it("matches a technology as a whole word or phrase, with its aliases", () => {
    expect(
      namesSkill("next-js", "Migrated the app to Next.js App Router"),
    ).toBe(true);
    expect(namesSkill("node-js", "Node.js (basic), REST APIs")).toBe(true);
    expect(
      namesSkill(
        "tanstack-query",
        "Introduced TanStack Query for server state",
      ),
    ).toBe(true);
    expect(namesSkill("postgresql", "Data in Postgres on Neon")).toBe(true);
    expect(namesSkill("react", "React, TypeScript, JavaScript")).toBe(true);
  });

  it("does not match a different technology or part of a word", () => {
    expect(
      namesSkill(
        "vite",
        "React, TypeScript, JavaScript, Next.js, TanStack Query",
      ),
    ).toBe(false);
    expect(namesSkill("go", "Google Analytics and good docs")).toBe(false);
    expect(namesSkill("java", "JavaScript and TypeScript")).toBe(false);
  });
});

describe("namesAnySkill", () => {
  it("is true when any cited line names any of the technologies", () => {
    expect(
      namesAnySkill(
        ["sqlite", "watermelondb"],
        ["React, TypeScript", "Offline sync with SQLite"],
      ),
    ).toBe(true);
    expect(
      namesAnySkill(
        ["sqlite", "watermelondb"],
        ["React, TypeScript, JavaScript"],
      ),
    ).toBe(false);
  });
});
