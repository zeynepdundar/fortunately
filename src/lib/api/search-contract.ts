import { z } from "zod";
import { ProviderId } from "@/lib/ai/provider-id";

/** Request body for POST /api/search, shared by the route and the client. */
export const SearchRequest = z.object({
  query: z.string().trim().min(1, "Type what to look for.").max(500),
  /** Picks the embedding model: it must be the one the postings were embedded with. */
  provider: ProviderId,
});
export type SearchRequest = z.input<typeof SearchRequest>;

export type SearchPassage = {
  id: string;
  kind: "requirement" | "section";
  text: string;
};

export type SearchResponse = {
  /** "keyword" when there is no embedding model (Anthropic) or it could not be reached. */
  mode: "hybrid" | "keyword" | "vector";
  postings: {
    analysisId: string;
    title: string | null;
    company: string | null;
    country: string | null;
    status: string;
    passages: SearchPassage[];
  }[];
};
