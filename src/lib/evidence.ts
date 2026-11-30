import { SKILL_ALIASES, normalizeSkill } from "@/lib/skills";

/** The canonical slug plus every alias that maps to it ("postgresql" -> "postgres"). */
function variants(skill: string): string[] {
  const slug = normalizeSkill(skill);
  if (!slug) return [];
  return [
    slug,
    ...Object.entries(SKILL_ALIASES)
      .filter(([, to]) => to === slug)
      .map(([from]) => from),
  ];
}

/** "Built apps in React and Node.js (basic)" -> "-built-apps-in-react-and-node-js-basic-" */
function slugText(text: string): string {
  return `-${normalizeSkill(text.replace(/[()[\],;:]/g, " ")) ?? ""}-`;
}

/** Whether the text names the technology, as a whole word or phrase ("Next.js" names next-js). */
export function namesSkill(skill: string, text: string): boolean {
  const haystack = slugText(text);
  return variants(skill).some((v) => haystack.includes(`-${v}-`));
}

/** Whether any of the texts names any of the technologies. */
export function namesAnySkill(skills: string[], texts: string[]): boolean {
  return skills.some((s) => texts.some((t) => namesSkill(s, t)));
}
