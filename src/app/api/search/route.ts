import { z } from "zod";
import { isDbEnabled } from "@/db";
import { getEmbedder } from "@/lib/ai/embedding";
import { isOllamaEnabled } from "@/lib/ai/provider";
import { KEY_HEADER } from "@/lib/api/extract-contract";
import { SearchRequest, type SearchResponse } from "@/lib/api/search-contract";
import { readWorkspaceId } from "@/lib/persistence/workspace";
import { searchPostings } from "@/lib/services/search-postings";

/**
 * Search the visitor's saved postings. No language model runs: this returns the
 * matching passages, and the page shows them. With Anthropic, or Ollama where it is
 * not reachable, it is keyword search only and says so.
 */
export async function POST(req: Request) {
  const parsed = SearchRequest.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return Response.json(
      {
        error: "invalid_input",
        issues: z.flattenError(parsed.error).fieldErrors,
      },
      { status: 400 },
    );
  }
  if (!isDbEnabled()) {
    return Response.json(
      {
        error: "db_required",
        message: "Search needs a database (DATABASE_URL) with saved postings.",
      },
      { status: 400 },
    );
  }

  const { query, provider } = parsed.data;
  const workspaceId = await readWorkspaceId();
  if (!workspaceId) {
    return Response.json({
      mode: "keyword",
      postings: [],
    } satisfies SearchResponse);
  }

  const embedder =
    provider === "ollama" && !isOllamaEnabled()
      ? null
      : getEmbedder({
          provider,
          apiKey: req.headers.get(KEY_HEADER)?.trim() || undefined,
        });
  const result = await searchPostings({ workspaceId, query, embedder });

  return Response.json({
    mode: result.mode,
    postings: result.hits.map((h) => ({
      analysisId: h.analysisId,
      title: h.title,
      company: h.company,
      country: h.country,
      status: h.status,
      passages: h.chunks.map((c) => ({ id: c.id, kind: c.kind, text: c.text })),
    })),
  } satisfies SearchResponse);
}
