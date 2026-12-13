/** Headings that introduce nice-to-have requirements. */
const NICE_HEADING =
  /\b(nice[\s-]to[\s-]haves?|bonus(?: points)?|preferred(?: qualifications| skills)?|should have|plus(?:es)?|good to have|extra points)\b/i;

/** Headings that introduce must-have requirements. Checked after NICE_HEADING. */
const MUST_HEADING =
  /\b(requirements|must[\s-]haves?|you have|(?:what )?you bring|your profile|about you|what you(?:'|’)?ll need|what we(?:'|’)?re looking for|what we are looking for|what we need from you|qualifications)\b/i;

const BULLET = /^\s*(?:[-*•]|\d+[.)])\s+\S/;

/** The heading text when the line is a heading: "## Bonus", "**Bonus**", "Nice to have:". */
function headingText(line: string): string | null {
  const trimmed = line.trim();
  const markdown = /^#{1,6}\s+(.+)$/.exec(trimmed);
  if (markdown) return markdown[1].trim();
  const bold = /^\*\*(.+?)\*\*:?$/.exec(trimmed);
  if (bold) return bold[1].trim();
  if (!BULLET.test(trimmed) && trimmed.length <= 60 && /:$/.test(trimmed))
    return trimmed.slice(0, -1).trim();
  return null;
}

export type SectionHint = { heading: string; lines: number };

export type RequirementSections = { must: SectionHint[]; nice: SectionHint[] };

/**
 * Must-have and nice-to-have sections and how many bullet lines each holds, found by code
 * so the model can be told what to expect. Small models sometimes skip a whole section.
 */
export function requirementSections(posting: string): RequirementSections {
  const sections: RequirementSections = { must: [], nice: [] };
  let current: SectionHint | null = null;
  for (const line of posting.split("\n")) {
    const heading = headingText(line);
    if (heading !== null) {
      const kind = NICE_HEADING.test(heading)
        ? "nice"
        : MUST_HEADING.test(heading)
          ? "must"
          : null;
      current = kind ? { heading, lines: 0 } : null;
      if (kind && current) sections[kind].push(current);
      continue;
    }
    if (current && BULLET.test(line)) current.lines++;
  }
  return {
    must: sections.must.filter((h) => h.lines > 0),
    nice: sections.nice.filter((h) => h.lines > 0),
  };
}

function listSections(hints: SectionHint[]): string {
  return hints
    .map((h) => `"${h.heading}" (${h.lines} line${h.lines === 1 ? "" : "s"})`)
    .join(", ");
}

/** Prompt sentences naming the sections to fill, or an empty string when none are found. */
export function sectionHint(posting: string): string {
  const { must, nice } = requirementSections(posting);
  const sentences: string[] = [];
  if (must.length > 0) {
    sentences.push(
      `This posting has must-have sections: ${listSections(must)}. Return every one of those lines as its own entry in mustHave.`,
    );
  }
  if (nice.length > 0) {
    sentences.push(
      `This posting has nice-to-have sections: ${listSections(nice)}. Return every one of those lines as its own entry in niceToHave.`,
    );
  }
  return sentences.join("\n");
}
