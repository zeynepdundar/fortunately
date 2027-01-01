-- Split dotted names ("Vue.js" -> "Vue js") before indexing, so "Vue" finds "Vue.js".
-- A generated column's expression cannot be altered: drop it (its index goes with it) and add it again.
ALTER TABLE "posting_chunks" DROP COLUMN "tsv";--> statement-breakpoint
ALTER TABLE "posting_chunks" ADD COLUMN "tsv" "tsvector" GENERATED ALWAYS AS (to_tsvector('english', regexp_replace("text", '(\w)\.(\w)', '\1 \2', 'g'))) STORED NOT NULL;--> statement-breakpoint
CREATE INDEX "posting_chunks_tsv_idx" ON "posting_chunks" USING gin ("tsv");
