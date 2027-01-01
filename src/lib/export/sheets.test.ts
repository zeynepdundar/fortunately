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
  return {
    analyses,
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
    expect(a[header.indexOf("Section")]).toBe("New postings");
    expect(row("b")[header.indexOf("Section")]).toBe("In progress");
    expect(row("b")[header.indexOf("Status")]).toBe("Applied");
  });

  it("groups technologies Missing, Partial, Met, most requested first, skipped included", () => {
    const base = input();
    const skipped = analysis("c", [[req("must", ["kubernetes"]), "missing"]], {
      status: "skipped",
      company: "Skipco",
    });
    const [, common] = buildSheets({
      ...base,
      analyses: [...base.analyses, skipped],
    });
    expect(common.rows).toEqual([
      ["kubernetes", 3, "Missing", "Acme, Skipco", 2, 1],
      ["graphql", 1, "Partial", "Acme", 0, 1],
      ["react", 2, "Met", "Acme", 2, 0],
    ]);
  });

  it("puts must-haves before more frequent nice-to-haves within a group", () => {
    const [, common] = buildSheets({
      ...input(),
      analyses: [
        analysis("x", [
          [req("nice", ["graphql"]), "missing"],
          [req("must", ["kubernetes"]), "missing"],
        ]),
        analysis("y", [[req("nice", ["graphql"]), "missing"]]),
      ],
    });
    expect(common.rows.map((r) => r[0])).toEqual(["kubernetes", "graphql"]);
  });

  it("marks a technology Not matched when no posting asking for it was matched", () => {
    const [, common] = buildSheets({
      ...input(),
      analyses: [analysis("x", [[req("must", ["rust"]), undefined]])],
    });
    expect(common.rows).toEqual([["rust", 1, "Not matched", "Acme", 1, 0]]);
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
    ]);
    const postings = workbook.getWorksheet("Postings")!;
    expect(postings.getRow(1).getCell(1).value).toBe("Title");
    expect(postings.rowCount).toBe(3);
  });
});
