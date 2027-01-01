import { STATUS_LABEL } from "@/lib/application-status";
import type { CriteriaConfig } from "@/lib/criteria/config";
import type { Profile } from "@/lib/criteria/engine";
import {
  buildPostingList,
  type ListedAnalysis,
  type ListedPosting,
} from "@/lib/criteria/postings-list";
import { normalizeSkill } from "@/lib/skills";

export type Cell = string | number | Date | null;
export type Sheet = {
  name: string;
  columns: { header: string; width: number }[];
  rows: Cell[][];
};

const WORK_MODE = {
  remote: "Remote",
  hybrid: "Hybrid",
  onsite: "On-site",
} as const;
const RELOCATION = {
  yes: "Offered",
  no: "Not offered",
  not_stated: "Not stated",
} as const;

const SECTION: Record<string, string> = {
  shown: "New postings",
  belowThreshold: "Below threshold",
  filteredOut: "Filtered out",
  inProgress: "In progress",
  closed: "Closed",
};

/** The two sheets of the Excel export: Postings and Common requirements. */
export function buildSheets({
  analyses,
  profile,
  config,
  baseUrl,
}: {
  analyses: ListedAnalysis[];
  profile: Profile;
  config: CriteriaConfig;
  baseUrl: string;
}): Sheet[] {
  const list = buildPostingList(analyses, profile, config);
  const ordered: [string, ListedPosting][] = (
    ["shown", "belowThreshold", "filteredOut", "inProgress", "closed"] as const
  ).flatMap((key) =>
    list[key].map((p) => [SECTION[key], p] as [string, ListedPosting]),
  );

  const postings: Sheet = {
    name: "Postings",
    columns: [
      { header: "Title", width: 34 },
      { header: "Company", width: 20 },
      { header: "Country", width: 9 },
      { header: "City", width: 14 },
      { header: "Work mode", width: 11 },
      { header: "Relocation", width: 12 },
      { header: "Must-haves met", width: 14 },
      { header: "Must-haves total", width: 15 },
      { header: "Must-haves partial", width: 16 },
      { header: "Must-haves missing", width: 17 },
      { header: "Nice-to-haves met", width: 16 },
      { header: "Nice-to-haves total", width: 17 },
      { header: "Years asked", width: 11 },
      { header: "Status", width: 11 },
      { header: "Status changed", width: 15 },
      { header: "Section", width: 15 },
      { header: "Analysed", width: 15 },
      { header: "Link", width: 30 },
    ],
    rows: ordered.map(([section, { analysis: a, evaluation }]) => {
      const { match } = evaluation;
      const years = a.requirements
        .map((r) => r.minYears)
        .filter((y): y is number => typeof y === "number" && y > 0);
      return [
        a.title,
        a.company,
        a.country,
        a.city,
        a.workMode ? WORK_MODE[a.workMode] : null,
        RELOCATION[a.relocation],
        match.matched ? match.must.met : null,
        match.must.total ||
          a.requirements.filter((r) => r.kind === "must").length,
        match.matched ? match.must.partial : null,
        match.matched ? match.must.missing : null,
        match.matched ? match.nice.met : null,
        match.nice.total ||
          a.requirements.filter((r) => r.kind === "nice").length,
        years.length ? Math.max(...years) : null,
        STATUS_LABEL[a.status],
        a.statusChangedAt,
        section,
        a.createdAt,
        `${baseUrl}/analyses/${a.analysisId}`,
      ];
    }),
  };

  return [postings, commonRequirements(analyses)];
}

type Verdict = "met" | "partial" | "missing";
const STATUS_ORDER = ["missing", "partial", "met", "unmatched"] as const;
type Status = (typeof STATUS_ORDER)[number];
const STATUS_LABEL_EXPORT: Record<Status, string> = {
  missing: "Missing",
  partial: "Partial",
  met: "Met",
  unmatched: "Not matched",
};
const BEST: Record<Verdict, number> = { missing: 0, partial: 1, met: 2 };

type SkillRow = {
  skill: string;
  postings: number;
  must: number;
  nice: number;
  askedBy: string[];
  /** Best verdict across postings: the CV proving it once means you have it. */
  best?: Verdict;
};

/**
 * One row per technology across every posting, skipped ones included: how often it is
 * asked, by whom, and whether your CV proves it anywhere. Grouped Missing, Partial, Met;
 * within a group, most often a must-have first, so the top rows are what to learn next.
 */
function commonRequirements(analyses: ListedAnalysis[]): Sheet {
  const skills = new Map<string, SkillRow>();
  for (const a of analyses) {
    const seen = new Map<string, "must" | "nice">();
    a.requirements.forEach((r, i) => {
      const named = r.skills
        .map((s) => ({ name: s, key: normalizeSkill(s) }))
        .filter((s): s is { name: string; key: string } => Boolean(s.key));
      const groups =
        r.anyOf && named.length > 1
          ? [
              {
                key: named.map((s) => s.key).join("|"),
                name: named.map((s) => s.name).join(" / "),
              },
            ]
          : named;
      const verdict = a.matches[i]?.verdict;
      for (const g of groups) {
        const row: SkillRow = skills.get(g.key) ?? {
          skill: g.name,
          postings: 0,
          must: 0,
          nice: 0,
          askedBy: [],
        };
        skills.set(g.key, row);
        // Must wins over nice within one posting.
        seen.set(g.key, seen.get(g.key) === "must" ? "must" : r.kind);
        if (verdict && (!row.best || BEST[verdict] > BEST[row.best]))
          row.best = verdict;
      }
    });
    for (const [key, kind] of seen) {
      const row = skills.get(key)!;
      row.postings++;
      row[kind]++;
      const by = a.company ?? a.title;
      if (!row.askedBy.includes(by)) row.askedBy.push(by);
    }
  }

  const status = (r: SkillRow): Status => r.best ?? "unmatched";
  return {
    name: "Common requirements",
    columns: [
      { header: "Technology", width: 26 },
      { header: "Postings asking", width: 15 },
      { header: "Status", width: 12 },
      { header: "Asked by", width: 40 },
      { header: "As must-have", width: 13 },
      { header: "As nice-to-have", width: 15 },
    ],
    rows: [...skills.values()]
      .sort(
        (a, b) =>
          STATUS_ORDER.indexOf(status(a)) - STATUS_ORDER.indexOf(status(b)) ||
          // A missing must-have can knock you out; a nice-to-have cannot.
          b.must - a.must ||
          b.postings - a.postings ||
          a.skill.localeCompare(b.skill),
      )
      .map((r) => [
        r.skill,
        r.postings,
        STATUS_LABEL_EXPORT[status(r)],
        r.askedBy.join(", "),
        r.must,
        r.nice,
      ]),
  };
}
