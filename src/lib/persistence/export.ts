import "server-only";
import { asc, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { analyses, cvs, matches, requirements } from "@/db/schema";
import type { AnalysisDetails } from "@/lib/export/sheets";

/** Requirement texts and the CV lines each match cites, for the Excel export. */
export async function loadExportDetails(
  analysisIds: string[],
): Promise<Map<string, AnalysisDetails>> {
  const result = new Map<string, AnalysisDetails>();
  if (analysisIds.length === 0) return result;
  const db = getDb();

  const reqRows = await db
    .select({
      id: requirements.id,
      analysisId: requirements.analysisId,
      text: requirements.text,
    })
    .from(requirements)
    .where(inArray(requirements.analysisId, analysisIds))
    .orderBy(asc(requirements.position));
  const matchRows = reqRows.length
    ? await db
        .select({
          requirementId: matches.requirementId,
          evidenceLines: matches.evidenceLines,
        })
        .from(matches)
        .where(
          inArray(
            matches.requirementId,
            reqRows.map((r) => r.id),
          ),
        )
    : [];
  const cvRows = await db
    .select({ analysisId: analyses.id, lines: cvs.lines })
    .from(analyses)
    .innerJoin(cvs, eq(analyses.cvId, cvs.id))
    .where(inArray(analyses.id, analysisIds));

  const evidenceByRequirement = new Map(
    matchRows.map((m) => [m.requirementId, m.evidenceLines]),
  );
  const linesByAnalysis = new Map(cvRows.map((c) => [c.analysisId, c.lines]));
  for (const r of reqRows) {
    const d = result.get(r.analysisId) ?? { texts: [], evidence: [] };
    result.set(r.analysisId, d);
    const lines = linesByAnalysis.get(r.analysisId) ?? [];
    d.texts.push(r.text);
    d.evidence.push(
      (evidenceByRequirement.get(r.id) ?? []).map((n) => ({
        n,
        text: lines.find((l) => l.n === n)?.text ?? "",
      })),
    );
  }
  return result;
}
