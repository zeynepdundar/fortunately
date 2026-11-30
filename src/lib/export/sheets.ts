import { STATUS_LABEL } from "@/lib/application-status";
import type { CriteriaConfig } from "@/lib/criteria/config";
import type { Profile } from "@/lib/criteria/engine";
import {
  buildPostingList,
  type ListedAnalysis,
  type ListedPosting,
} from "@/lib/criteria/postings-list";
import { normalizeSkill } from "@/lib/skills";

/** Requirement texts and cited CV lines of one analysis, in requirement order. */
export type AnalysisDetails = {
  texts: string[];
  evidence: { n: number; text: string }[][];
};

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
const VERDICT = { met: "Met", partial: "Partial", missing: "Missing" } as const;

const SECTION: Record<string, string> = {
  shown: "To decide",
  belowThreshold: "Below threshold",
  filteredOut: "Filtered out",
  inProgress: "In progress",
  closed: "Closed",
};

/** The three sheets of the Excel export: Postings, Common requirements and Requirements. */
export function buildSheets({
  analyses,
  details,
  profile,
  config,
  baseUrl,
}: {
  analyses: ListedAnalysis[];
  details: Map<string, AnalysisDetails>;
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

  // Common requirements: one row per skill (alternatives kept together), one count per posting.
  type SkillRow = {
    skill: string;
    postings: number;
    must: number;
    nice: number;
    met: number;
    partial: number;
    missing: number;
  };
  const skills = new Map<string, SkillRow>();
  for (const a of analyses) {
    const seen = new Map<
      string,
      { row: SkillRow; kind: "must" | "nice"; verdict?: string }
    >();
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
      for (const g of groups) {
        const row = skills.get(g.key) ?? {
          skill: g.name,
          postings: 0,
          must: 0,
          nice: 0,
          met: 0,
          partial: 0,
          missing: 0,
        };
        skills.set(g.key, row);
        const prev = seen.get(g.key);
        const verdict = a.matches[i]?.verdict;
        // Must wins over nice; the worst verdict wins.
        seen.set(g.key, {
          row,
          kind: prev?.kind === "must" || r.kind === "must" ? "must" : "nice",
          verdict: worst(prev?.verdict, verdict),
        });
      }
    });
    for (const { row, kind, verdict } of seen.values()) {
      row.postings++;
      row[kind]++;
      if (verdict === "met" || verdict === "partial" || verdict === "missing")
        row[verdict]++;
    }
  }
  const common: Sheet = {
    name: "Common requirements",
    columns: [
      { header: "Technology", width: 26 },
      { header: "Postings asking", width: 15 },
      { header: "As must-have", width: 13 },
      { header: "As nice-to-have", width: 15 },
      { header: "Met", width: 8 },
      { header: "Partial", width: 8 },
      { header: "Missing", width: 9 },
    ],
    rows: [...skills.values()]
      .sort(
        (a, b) =>
          b.postings - a.postings ||
          b.missing - a.missing ||
          a.skill.localeCompare(b.skill),
      )
      .map((s) => [
        s.skill,
        s.postings,
        s.must,
        s.nice,
        s.met,
        s.partial,
        s.missing,
      ]),
  };

  const requirements: Sheet = {
    name: "Requirements",
    columns: [
      { header: "Posting", width: 30 },
      { header: "Company", width: 18 },
      { header: "Requirement", width: 50 },
      { header: "Kind", width: 7 },
      { header: "Category", width: 12 },
      { header: "Technologies", width: 24 },
      { header: "One of", width: 7 },
      { header: "Years", width: 7 },
      { header: "Verdict", width: 9 },
      { header: "CV evidence", width: 60 },
    ],
    rows: ordered.flatMap(([, { analysis: a }]) => {
      const d = details.get(a.analysisId);
      return a.requirements.map((r, i) => [
        a.title,
        a.company,
        d?.texts[i] ?? null,
        r.kind === "must" ? "Must" : "Nice",
        r.category,
        r.skills.join(", "),
        r.anyOf && r.skills.length > 1 ? "yes" : null,
        r.minYears,
        a.matches[i] ? VERDICT[a.matches[i].verdict] : null,
        d?.evidence[i]?.map((e) => `L${e.n}: ${e.text}`).join("\n") || null,
      ]);
    }),
  };

  return [postings, common, requirements];
}

const RANK: Record<string, number> = { met: 0, partial: 1, missing: 2 };
function worst(a?: string, b?: string): string | undefined {
  if (!a) return b;
  if (!b) return a;
  return RANK[b] > RANK[a] ? b : a;
}
