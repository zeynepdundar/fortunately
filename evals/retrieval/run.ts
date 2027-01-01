/**
 * Retrieval eval: how well posting search finds the right postings.
 *
 *   pnpm eval:retrieval                     # Ollama, nomic-embed-text
 *   pnpm eval:retrieval --provider openai   # OPENAI_API_KEY in .env.local
 *
 * Loads the 25 synthetic postings of the extraction eval (with their gold requirements,
 * so no language model runs) into an in-memory Postgres with pgvector, chunks and embeds
 * them as the app does, then runs every labelled query in evals/retrieval/queries.json
 * three ways: keyword only, vector only and hybrid. Writes
 * evals/retrieval/results/<embedder>__<search version>.json and the table in
 * evals/retrieval/README.md.
 */
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite-pgvector";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { format } from "prettier";
import { setDatabase } from "@/db";
import * as schema from "@/db/schema";
import { getEmbedder } from "@/lib/ai/embedding";
import { ProviderId } from "@/lib/ai/provider-id";
import { indexAnalysis } from "@/lib/services/index-posting";
import {
  SEARCH_VERSION,
  searchPostings,
  type SearchMode,
} from "@/lib/services/search-postings";
import { loadCases } from "../cases";
import { replaceBetweenMarkers } from "../report";
import {
  K,
  loadQueries,
  scoreQuery,
  summarize,
  type QueryScore,
  type Summary,
} from "./score";

const DIR = path.join(process.cwd(), "evals", "retrieval");
const RESULTS = path.join(DIR, "results");
const README = path.join(DIR, "README.md");
const MODES: SearchMode[] = ["keyword", "vector", "hybrid"];

export type RetrievalRun = {
  embedder: string;
  searchVersion: string;
  date: string;
  postings: number;
  chunks: number;
  modes: Record<SearchMode, { summary: Summary; queries: QueryScore[] }>;
};

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

async function main() {
  const { values } = parseArgs({
    options: { provider: { type: "string", default: "ollama" } },
  });
  const provider = ProviderId.parse(values.provider);
  const embedder = getEmbedder({
    provider,
    apiKey: provider === "openai" ? process.env.OPENAI_API_KEY : undefined,
  });
  if (!embedder) {
    throw new Error(`${provider} has no embedding model to evaluate.`);
  }

  const db = drizzle(new PGlite({ extensions: { vector } }), { schema });
  await migrate(db, { migrationsFolder: "drizzle" });
  setDatabase(db);

  const [{ id: workspaceId }] = await db
    .insert(schema.workspaces)
    .values({})
    .returning();
  const caseOf = new Map<string, string>();
  const started = performance.now();
  let chunks = 0;
  const cases = loadCases();
  for (const c of cases) {
    const [posting] = await db
      .insert(schema.postings)
      .values({
        workspaceId,
        rawText: c.posting,
        contentHash: c.id,
        title: c.id,
      })
      .returning();
    caseOf.set(posting.id, c.id.slice(0, 2));
    const facts = c.gold.facts;
    const [analysis] = await db
      .insert(schema.analyses)
      .values({
        postingId: posting.id,
        provider: "gold",
        model: "gold",
        promptVersion: "gold",
        status: "done",
        jobTitle: facts.title,
        company: facts.company,
        country: facts.country,
        city: facts.city,
        workMode: facts.workMode,
        relocation: facts.relocation,
      })
      .returning();
    await db.insert(schema.requirements).values(
      c.gold.requirements.map((r, position) => ({
        analysisId: analysis.id,
        position,
        text: r.text,
        kind: r.kind,
        category: r.category,
        skills: r.skills,
        anyOf: r.anyOf,
        minYears: r.minYears,
      })),
    );
    const result = await indexAnalysis(analysis.id, embedder);
    if (result.status !== "indexed" || !result.embedded) {
      throw new Error(`Could not embed ${c.id} with ${embedder.id}.`);
    }
    chunks += result.chunks;
  }
  const indexSeconds = ((performance.now() - started) / 1000).toFixed(1);
  console.log(
    `Indexed ${cases.length} postings, ${chunks} chunks with ${embedder.id} in ${indexSeconds}s`,
  );

  const queries = loadQueries();
  const modes = {} as RetrievalRun["modes"];
  for (const mode of MODES) {
    const scores: QueryScore[] = [];
    for (const q of queries) {
      const { hits } = await searchPostings({
        workspaceId,
        query: q.query,
        embedder,
        mode,
        limit: K,
      });
      scores.push(
        scoreQuery(
          q,
          hits.map((h) => caseOf.get(h.postingId)!),
        ),
      );
    }
    modes[mode] = { summary: summarize(scores), queries: scores };
  }

  const run: RetrievalRun = {
    embedder: embedder.id,
    searchVersion: SEARCH_VERSION,
    date: new Date().toISOString().slice(0, 10),
    postings: cases.length,
    chunks,
    modes,
  };
  mkdirSync(RESULTS, { recursive: true });
  const slug = `${embedder.id.replace(/[^a-z0-9.-]+/gi, "-")}__${SEARCH_VERSION}`;
  writeFileSync(
    path.join(RESULTS, `${slug}.json`),
    await format(JSON.stringify(run), { parser: "json" }),
  );

  printRun(run);
  const runs = readdirSync(RESULTS)
    .filter((f) => f.endsWith(".json"))
    .map(
      (f) =>
        JSON.parse(readFileSync(path.join(RESULTS, f), "utf8")) as RetrievalRun,
    );
  writeFileSync(
    README,
    await format(
      replaceBetweenMarkers(readFileSync(README, "utf8"), renderTable(runs)),
      {
        parser: "markdown",
      },
    ),
  );
}

const pct = (n: number | null | undefined) =>
  n === null || n === undefined ? "–" : `${Math.round(n * 100)}%`;

/** One row per run and mode, in search-version order. */
export function renderTable(runs: RetrievalRun[]): string {
  const header =
    "| Search | Embedder | Mode | Recall@5 | MRR | Exact terms | Other words | Questions | No-match queries left empty | Date |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |";
  const rows = [...runs]
    .sort(
      (a, b) =>
        a.searchVersion.localeCompare(b.searchVersion, undefined, {
          numeric: true,
        }) || a.embedder.localeCompare(b.embedder),
    )
    .flatMap((r) =>
      MODES.map((mode) => {
        const s = r.modes[mode].summary;
        return `| ${r.searchVersion} | ${r.embedder} | ${mode} | ${pct(s.recall)} | ${s.mrr.toFixed(2)} | ${pct(s.byType.exact?.recall)} | ${pct(s.byType.meaning?.recall)} | ${pct(s.byType.question?.recall)} | ${pct(s.noneEmpty)} | ${r.date} |`;
      }),
    );
  return [header, ...rows].join("\n");
}

function printRun(run: RetrievalRun) {
  for (const mode of MODES) {
    const s = run.modes[mode].summary;
    console.log(
      `${mode.padEnd(8)} recall@${K} ${pct(s.recall).padStart(4)}  MRR ${s.mrr.toFixed(2)}  exact ${pct(s.byType.exact?.recall)}  meaning ${pct(s.byType.meaning?.recall)}  question ${pct(s.byType.question?.recall)}  none-empty ${pct(s.noneEmpty)}`,
    );
  }
  console.log("\nHybrid misses:");
  for (const q of run.modes.hybrid.queries) {
    if (q.recall !== null && q.recall < 1) {
      console.log(
        `  ${q.id}: recall ${pct(q.recall)}, got [${q.ranked.join(" ")}]`,
      );
    }
  }
}

main().then(
  () => process.exit(0),
  (error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  },
);
