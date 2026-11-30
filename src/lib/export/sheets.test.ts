import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { DEFAULT_CRITERIA } from "@/lib/criteria/config";
import {
  EMPTY_PROFILE,
  type ListedAnalysis,
} from "@/lib/criteria/postings-list";
import { buildSheets } from "./sheets";
import { toXlsx } from "./xlsx";

type Req = ListedAnalysis["requirements"][number];
const req = (
  kind: "must" | "nice",
  skills: string[],
  overrides: Partial<Req> = {},
): Req => ({
  kind,
  category: skills.length ? "technology" : "other",
  skills,
  anyOf: false,
  minYears: null,
  ...overrides,
});

const analysis = (
  id: string,
  reqs: [Req, "met" | "partial" | "missing" | undefined][],
  overrides: Partial<ListedAnalysis> = {},
): ListedAnalysis => ({
  analysisId: id,
  postingId: `p-${id}`,
  status: "new",
  statusChangedAt: null,
  title: `Job ${id}`,
  company: "Acme",
  city: "Berlin",
  country: "DE",
  workMode: "hybrid",
  relocation: "yes",
  createdAt: new Date("2026-11-30T10:00:00Z"),
  requirements: reqs.map(([r]) => r),
  matches: reqs.map(([, v]) => (v ? { verdict: v } : undefined)),
  ...overrides,
});

const input = () => {
  const analyses = [
    analysis("a", [
      [req("must", ["react"], { minYears: 4 }), "met"],
      [req("must", ["kubernetes"]), "missing"],
      [req("nice", ["graphql"]), "partial"],
    ]),
    analysis(
      "b",
      [
        [req("must", ["react"]), "partial"],
        [req("nice", ["kubernetes"]), "missing"],
      ],
      { status: "applied" },
    ),
  ];
  const details = new Map([
    [
      "a",
      {
        texts: ["4+ years of React", "Kubernetes", "GraphQL"],
        evidence: [
          [{ n: 7, text: "Built React apps" }],
          [],
          [{ n: 9, text: "Apollo" }],
        ],
      },
    ],
  ]);
  return {
    analyses,
    details,
    profile: EMPTY_PROFILE,
    config: DEFAULT_CRITERIA,
    baseUrl: "https://example.test",
  };
};

describe("buildSheets", () => {
  it("writes one Postings row per posting with counts, section and link", () => {
    const [postings] = buildSheets(input());
    const header = postings.columns.map((c) => c.header);
    const row = (id: string) =>
      postings.rows.find(
        (r) =>
          r[header.indexOf("Link")] === `https://example.test/analyses/${id}`,
      )!;
    const a = row("a");
    expect(a[header.indexOf("Must-haves met")]).toBe(1);
    expect(a[header.indexOf("Must-haves total")]).toBe(2);
    expect(a[header.indexOf("Must-haves missing")]).toBe(1);
    expect(a[header.indexOf("Years asked")]).toBe(4);
    expect(a[header.indexOf("Section")]).toBe("To decide");
    expect(row("b")[header.indexOf("Section")]).toBe("In progress");
    expect(row("b")[header.indexOf("Status")]).toBe("Applied");
  });

  it("counts each technology once per posting, must over nice, worst verdict", () => {
    const [, common] = buildSheets(input());
    expect(common.rows).toEqual([
      ["kubernetes", 2, 1, 1, 0, 0, 2],
      ["react", 2, 2, 0, 1, 1, 0],
      ["graphql", 1, 0, 1, 0, 1, 0],
    ]);
  });

  it("lists every requirement with its verdict and cited CV lines", () => {
    const [, , requirements] = buildSheets(input());
    expect(requirements.rows).toHaveLength(5);
    const first = requirements.rows[0];
    expect(first[2]).toBe("4+ years of React");
    expect(first[8]).toBe("Met");
    expect(first[9]).toBe("L7: Built React apps");
  });
});

describe("toXlsx", () => {
  it("writes a workbook that Excel can read back", async () => {
    const buffer = await toXlsx(buildSheets(input()));
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(
      buffer as unknown as Parameters<typeof workbook.xlsx.load>[0],
    );
    expect(workbook.worksheets.map((w) => w.name)).toEqual([
      "Postings",
      "Common requirements",
      "Requirements",
    ]);
    const postings = workbook.getWorksheet("Postings")!;
    expect(postings.getRow(1).getCell(1).value).toBe("Title");
    expect(postings.rowCount).toBe(3);
  });
});
