import { sql } from "drizzle-orm";
import {
  boolean,
  customType,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
  vector,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";

const id = () => uuid("id").primaryKey().defaultRandom();
const createdAt = () =>
  timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

export const requirementKind = pgEnum("requirement_kind", ["must", "nice"]);
export const requirementCategory = pgEnum("requirement_category", [
  "technology",
  "experience",
  "domain",
  "education",
  "soft_skill",
  "other",
]);
export const verdict = pgEnum("verdict", ["met", "partial", "missing"]);
export const analysisStatus = pgEnum("analysis_status", [
  "running",
  "done",
  "error",
]);
export const spanType = pgEnum("span_type", ["step", "llm", "tool"]);
export const workMode = pgEnum("work_mode", ["remote", "hybrid", "onsite"]);
export const relocationSupport = pgEnum("relocation_support", [
  "yes",
  "no",
  "not_stated",
]);

export const applicationStatus = pgEnum("application_status", [
  "new",
  "applied",
  "interview",
  "offer",
  "rejected",
  "skipped",
]);

/** Anonymous visitor, identified by a random id in an httpOnly cookie. */
export const workspaces = pgTable("workspaces", {
  id: id(),
  createdAt: createdAt(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const cvs = pgTable("cvs", {
  id: id(),
  workspaceId: uuid("workspace_id").references(() => workspaces.id, {
    onDelete: "cascade",
  }),
  title: text("title").notNull(),
  rawText: text("raw_text").notNull(),
  /** Numbered lines, fixed at upload: [{ n, text }]. Evidence refers to `n`. */
  lines: jsonb("lines").$type<{ n: number; text: string }[]>().notNull(),
  isSample: boolean("is_sample").notNull().default(false),
  createdAt: createdAt(),
});

export const postings = pgTable("postings", {
  id: id(),
  workspaceId: uuid("workspace_id").references(() => workspaces.id, {
    onDelete: "cascade",
  }),
  sourceUrl: text("source_url"),
  title: text("title"),
  company: text("company"),
  rawText: text("raw_text").notNull(),
  contentHash: text("content_hash").notNull(),
  isSample: boolean("is_sample").notNull().default(false),
  /** Where the visitor stands with this posting; kept across re-analyses. */
  status: applicationStatus("status").notNull().default("new"),
  statusChangedAt: timestamp("status_changed_at", { withTimezone: true }),
  createdAt: createdAt(),
});

export const analyses = pgTable("analyses", {
  id: id(),
  postingId: uuid("posting_id")
    .notNull()
    .references(() => postings.id, { onDelete: "cascade" }),
  /** Null for an extraction-only analysis (no CV matched yet). */
  cvId: uuid("cv_id").references(() => cvs.id, { onDelete: "cascade" }),
  provider: text("provider").notNull(),
  model: text("model").notNull(),
  promptVersion: text("prompt_version").notNull(),
  status: analysisStatus("status").notNull().default("running"),
  tokensIn: integer("tokens_in").notNull().default(0),
  tokensOut: integer("tokens_out").notNull().default(0),
  costUsd: numeric("cost_usd", { precision: 10, scale: 6 })
    .notNull()
    .default("0"),
  latencyMs: integer("latency_ms"),
  /** Facts extracted from the posting by this analysis. */
  jobTitle: text("job_title"),
  company: text("company"),
  country: text("country"),
  city: text("city"),
  workMode: workMode("work_mode"),
  relocation: relocationSupport("relocation"),
  createdAt: createdAt(),
});

export const requirements = pgTable("requirements", {
  id: id(),
  analysisId: uuid("analysis_id")
    .notNull()
    .references(() => analyses.id, { onDelete: "cascade" }),
  position: integer("position").notNull(),
  text: text("text").notNull(),
  kind: requirementKind("kind").notNull(),
  category: requirementCategory("category").notNull(),
  /** Canonical slugs ("react"), so the gap dashboard can group across postings. */
  skills: text("skills").array().notNull().default([]),
  /** true when the skills are alternatives: any one is enough. */
  anyOf: boolean("any_of").notNull().default(false),
  minYears: integer("min_years"),
});

export const matches = pgTable("matches", {
  id: id(),
  requirementId: uuid("requirement_id")
    .notNull()
    .references(() => requirements.id, { onDelete: "cascade" }),
  verdict: verdict("verdict").notNull(),
  evidenceLines: integer("evidence_lines").array().notNull().default([]),
  rationale: text("rationale").notNull().default(""),
  /** false = the model cited lines that do not exist; verdict was forced to missing. */
  verified: boolean("verified").notNull(),
  /** The model's verdict when no cited line named a required technology and it was lowered. */
  downgradedFrom: verdict("downgraded_from"),
});

export const traceSpans = pgTable("trace_spans", {
  id: id(),
  analysisId: uuid("analysis_id")
    .notNull()
    .references(() => analyses.id, { onDelete: "cascade" }),
  parentId: uuid("parent_id").references((): AnyPgColumn => traceSpans.id, {
    onDelete: "cascade",
  }),
  name: text("name").notNull(),
  type: spanType("type").notNull(),
  model: text("model"),
  tokensIn: integer("tokens_in"),
  tokensOut: integer("tokens_out"),
  costUsd: numeric("cost_usd", { precision: 10, scale: 6 }),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
  endedAt: timestamp("ended_at", { withTimezone: true }),
  status: text("status").notNull().default("ok"),
  meta: jsonb("meta").$type<Record<string, unknown>>(),
});

/** One profile per workspace: what the criteria engine compares postings against. */
export const profiles = pgTable("profiles", {
  workspaceId: uuid("workspace_id")
    .primaryKey()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  yearsOfExperience: integer("years_of_experience"),
  /** ISO 3166-1 alpha-2 codes, e.g. ["DE", "NL"]. */
  targetCountries: text("target_countries").array().notNull().default([]),
  relocationNeeded: boolean("relocation_needed").notNull().default(false),
  /** The CV used for matching; older CVs stay so past analyses keep their evidence. */
  activeCvId: uuid("active_cv_id").references(() => cvs.id, {
    onDelete: "set null",
  }),
  /** The user's CriteriaConfig as JSON; null means the defaults. */
  criteria: jsonb("criteria"),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

/** Fixed by the pgvector column: every embedding model must produce this many dimensions. */
export const EMBEDDING_DIMENSIONS = 768;

export const chunkKind = pgEnum("chunk_kind", ["requirement", "section"]);

/**
 * "Vue.js", "Node.js" and "ASP.NET" are one token to Postgres, so "Vue" would not find
 * "Vue.js". A dot between two letters or digits becomes a space, in the chunks (below)
 * and in the query (keywordSearch).
 */
export const DOTTED = String.raw`(\w)\.(\w)`;
const TSV_SOURCE = String.raw`to_tsvector('english', regexp_replace("text", '(\w)\.(\w)', '\1 \2', 'g'))`;

const tsvector = customType<{ data: string }>({ dataType: () => "tsvector" });

/**
 * A searchable piece of a posting: one requirement, or one paragraph of the posting text.
 * `tsv` serves keyword search and always exists; `embedding` serves semantic search and is
 * null when no embedding model is configured (Anthropic has none).
 */
export const postingChunks = pgTable(
  "posting_chunks",
  {
    id: id(),
    workspaceId: uuid("workspace_id").references(() => workspaces.id, {
      onDelete: "cascade",
    }),
    postingId: uuid("posting_id")
      .notNull()
      .references(() => postings.id, { onDelete: "cascade" }),
    /** The analysis whose requirements were chunked; re-analysing replaces the chunks. */
    analysisId: uuid("analysis_id")
      .notNull()
      .references(() => analyses.id, { onDelete: "cascade" }),
    requirementId: uuid("requirement_id").references(() => requirements.id, {
      onDelete: "cascade",
    }),
    kind: chunkKind("kind").notNull(),
    position: integer("position").notNull(),
    text: text("text").notNull(),
    embedding: vector("embedding", { dimensions: EMBEDDING_DIMENSIONS }),
    /** e.g. "ollama:nomic-embed-text"; chunks from another model are re-embedded. */
    embeddingModel: text("embedding_model"),
    tsv: tsvector("tsv").notNull().generatedAlwaysAs(sql.raw(TSV_SOURCE)),
    createdAt: createdAt(),
  },
  (t) => [
    index("posting_chunks_workspace_idx").on(t.workspaceId),
    index("posting_chunks_posting_idx").on(t.postingId),
    index("posting_chunks_embedding_idx").using(
      "hnsw",
      t.embedding.op("vector_cosine_ops"),
    ),
    index("posting_chunks_tsv_idx").using("gin", t.tsv),
  ],
);
