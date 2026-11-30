import { isDbEnabled } from "@/db";
import { DEFAULT_CRITERIA } from "@/lib/criteria/config";
import { toEngineProfile } from "@/lib/criteria/postings-list";
import { buildSheets } from "@/lib/export/sheets";
import { toXlsx } from "@/lib/export/xlsx";
import { loadExportDetails } from "@/lib/persistence/export";
import { listLatestAnalyses } from "@/lib/persistence/postings";
import { getCriteria, getProfile } from "@/lib/persistence/profile";
import { readWorkspaceId } from "@/lib/persistence/workspace";

/** GET: the workspace's postings as an .xlsx file (Postings, Common requirements, Requirements). */
export async function GET(request: Request) {
  if (!isDbEnabled())
    return Response.json({ error: "db_required" }, { status: 400 });
  const workspaceId = await readWorkspaceId();
  if (!workspaceId)
    return Response.json({ error: "no_postings" }, { status: 404 });

  const [analyses, profile, criteria] = await Promise.all([
    listLatestAnalyses(workspaceId),
    getProfile(workspaceId),
    getCriteria(workspaceId),
  ]);
  const details = await loadExportDetails(analyses.map((a) => a.analysisId));
  const sheets = buildSheets({
    analyses,
    details,
    profile: toEngineProfile(profile),
    config: criteria?.config ?? DEFAULT_CRITERIA,
    baseUrl: new URL(request.url).origin,
  });
  const file = await toXlsx(sheets);
  const date = new Date().toISOString().slice(0, 10);
  return new Response(new Uint8Array(file), {
    headers: {
      "content-type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="fortunately-postings-${date}.xlsx"`,
      "cache-control": "no-store",
    },
  });
}
