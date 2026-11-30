import { namesAnySkill } from "./evidence";
import type { Match } from "./schemas";

export type CvLine = { n: number; text: string };

/** Split CV text into 1-based numbered, non-empty lines. */
export function toNumberedLines(raw: string): CvLine[] {
  return raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map((text, i) => ({ n: i + 1, text }));
}

/** Render numbered lines for the prompt: "12| Built a design system in React". */
export function formatForPrompt(lines: CvLine[]): string {
  return lines.map((l) => `${l.n}| ${l.text}`).join("\n");
}

export type VerifiedMatch = Match & {
  verified: boolean;
  downgradedFrom: "met" | "partial" | null;
};

/**
 * Evidence checks enforced in code, not by prompt:
 * - every cited line must exist; a met/partial verdict without valid evidence becomes missing;
 * - for a requirement that names technologies, at least one cited line must name one of
 *   them, otherwise the verdict is lowered one step (met -> partial, partial -> missing).
 */
export function verifyMatch(
  match: Match,
  lines: CvLine[],
  skills: string[] = [],
): VerifiedMatch {
  const known = new Map(lines.map((l) => [l.n, l.text]));
  const cited = [...new Set(match.evidenceLines)];
  const evidenceLines = cited.filter((n) => known.has(n));
  const allCitedExist = evidenceLines.length === cited.length;

  if (match.verdict === "missing") {
    return {
      ...match,
      evidenceLines: [],
      verified: true,
      downgradedFrom: null,
    };
  }
  if (evidenceLines.length === 0 || !allCitedExist) {
    return {
      ...match,
      verdict: "missing",
      evidenceLines: [],
      verified: false,
      downgradedFrom: null,
    };
  }
  const texts = evidenceLines.map((n) => known.get(n) ?? "");
  if (skills.length > 0 && !namesAnySkill(skills, texts)) {
    return match.verdict === "met"
      ? {
          ...match,
          verdict: "partial",
          evidenceLines,
          verified: true,
          downgradedFrom: "met",
        }
      : {
          ...match,
          verdict: "missing",
          evidenceLines: [],
          verified: true,
          downgradedFrom: "partial",
        };
  }
  return { ...match, evidenceLines, verified: true, downgradedFrom: null };
}
