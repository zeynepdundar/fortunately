/**
 * Index postings saved before posting search existed, and embed chunks that have no
 * embedding or one from another model. Safe to run again: it only does what is missing.
 *
 *   pnpm embed:backfill                     # Ollama, nomic-embed-text
 *   pnpm embed:backfill --provider openai   # OPENAI_API_KEY in .env.local
 */
import { parseArgs } from "node:util";
import { getEmbedder } from "@/lib/ai/embedding";
import { ProviderId } from "@/lib/ai/provider-id";
import {
  countChunksByModel,
  listAnalysesToIndex,
  listChunksToEmbed,
  setChunkEmbedding,
} from "@/lib/persistence/chunks";
import { embeddingInput, embeddingKey } from "@/lib/rag/chunk";
import { indexAnalysis } from "@/lib/services/index-posting";

const BATCH = 64;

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
    console.log(
      `${provider} has no embedding model: chunks are saved for keyword search only.`,
    );
  }

  const toIndex = await listAnalysesToIndex();
  console.log(`Postings to chunk: ${toIndex.length}`);
  for (const analysisId of toIndex) {
    const result = await indexAnalysis(analysisId, null);
    if (result.status === "indexed") {
      console.log(`  ${analysisId}: ${result.chunks} chunks`);
    }
  }

  if (embedder) {
    let embedded = 0;
    const started = performance.now();
    for (;;) {
      const key = embeddingKey(embedder.id);
      const batch = await listChunksToEmbed(key, BATCH);
      if (batch.length === 0) break;
      const vectors = await embedder.embed(
        batch.map((c) => embeddingInput(c, c)),
        "document",
      );
      for (const [i, chunk] of batch.entries()) {
        await setChunkEmbedding(chunk.id, vectors[i], key);
      }
      embedded += batch.length;
      console.log(`  embedded ${embedded} chunks as ${key}`);
    }
    const seconds = ((performance.now() - started) / 1000).toFixed(1);
    console.log(`Embedded ${embedded} chunks in ${seconds}s`);
  }

  for (const row of await countChunksByModel()) {
    console.log(`${row.model ?? "keyword only"}: ${row.chunks} chunks`);
  }
}

main().then(
  () => process.exit(0),
  (error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  },
);
