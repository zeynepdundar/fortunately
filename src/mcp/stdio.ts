/**
 * Fortunately's MCP server over stdio: `pnpm --silent mcp`.
 * stdout carries the protocol, so everything else goes to stderr.
 */
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { eq } from "drizzle-orm";
import { getDb, isDbEnabled } from "@/db";
import { workspaces } from "@/db/schema";
import { EMBEDDING_MODEL, getEmbedder } from "@/lib/ai/embedding";
import { checkOllama, getModel } from "@/lib/ai/provider";
import { readMcpConfig } from "./config";
import { createServer } from "./server";

const log = (message: string) => console.error(`[fortunately-mcp] ${message}`);

async function main() {
  const read = readMcpConfig(process.env, { dbEnabled: isDbEnabled() });
  if (!read.ok) {
    log(`Can't start:\n- ${read.problems.join("\n- ")}`);
    process.exit(1);
  }
  const { config } = read;

  if (config.workspaceId) {
    const [found] = await getDb()
      .select({ id: workspaces.id })
      .from(workspaces)
      .where(eq(workspaces.id, config.workspaceId))
      .limit(1);
    if (!found) {
      log(
        "Can't start: FORTUNATELY_WORKSPACE_ID is not a workspace in this database. Copy it from the web app that uses the same DATABASE_URL.",
      );
      process.exit(1);
    }
  } else {
    log("No DATABASE_URL: postings are analysed but not saved.");
  }

  // Only a warning: Ollama may be started after the client connects.
  if (config.provider === "ollama") {
    const status = await checkOllama(config.modelId);
    if (status === "unreachable") {
      log("Can't reach Ollama yet. Open the Ollama app or run `ollama serve`.");
    } else if (status === "model_missing") {
      log(
        `Ollama doesn't have ${config.modelId}. Run \`ollama pull ${config.modelId}\`.`,
      );
    }
  }

  const embeddingModel = EMBEDDING_MODEL[config.provider];
  if (!embeddingModel) {
    log(
      `${config.provider} has no embedding model: posting search uses keywords only.`,
    );
  } else if (
    config.provider === "ollama" &&
    (await checkOllama(embeddingModel)) === "model_missing"
  ) {
    log(
      `Ollama doesn't have ${embeddingModel}: posting search uses keywords only. Run \`ollama pull ${embeddingModel}\`.`,
    );
  }

  const server = createServer({
    config,
    embedder: getEmbedder({ provider: config.provider, apiKey: config.apiKey }),
    model: getModel({
      provider: config.provider,
      modelId: config.modelId,
      apiKey: config.apiKey,
    }),
  });
  await server.connect(new StdioServerTransport());
  log(`Ready: ${config.provider} · ${config.modelId}`);
}

main().catch((error) => {
  log(`Stopped: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
