-- pgvector: Neon, the pgvector/pgvector Docker image and PGlite (with its vector extension) all ship it.
CREATE EXTENSION IF NOT EXISTS vector;--> statement-breakpoint
CREATE TYPE "public"."chunk_kind" AS ENUM('requirement', 'section');--> statement-breakpoint
CREATE TABLE "posting_chunks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid,
	"posting_id" uuid NOT NULL,
	"analysis_id" uuid NOT NULL,
	"requirement_id" uuid,
	"kind" "chunk_kind" NOT NULL,
	"position" integer NOT NULL,
	"text" text NOT NULL,
	"embedding" vector(768),
	"embedding_model" text,
	"tsv" "tsvector" GENERATED ALWAYS AS (to_tsvector('english', "text")) STORED NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "posting_chunks" ADD CONSTRAINT "posting_chunks_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "posting_chunks" ADD CONSTRAINT "posting_chunks_posting_id_postings_id_fk" FOREIGN KEY ("posting_id") REFERENCES "public"."postings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "posting_chunks" ADD CONSTRAINT "posting_chunks_analysis_id_analyses_id_fk" FOREIGN KEY ("analysis_id") REFERENCES "public"."analyses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "posting_chunks" ADD CONSTRAINT "posting_chunks_requirement_id_requirements_id_fk" FOREIGN KEY ("requirement_id") REFERENCES "public"."requirements"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "posting_chunks_workspace_idx" ON "posting_chunks" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "posting_chunks_posting_idx" ON "posting_chunks" USING btree ("posting_id");--> statement-breakpoint
CREATE INDEX "posting_chunks_embedding_idx" ON "posting_chunks" USING hnsw ("embedding" vector_cosine_ops);--> statement-breakpoint
CREATE INDEX "posting_chunks_tsv_idx" ON "posting_chunks" USING gin ("tsv");