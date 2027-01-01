import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { LanguageModel } from "ai";
import type { Embedder } from "@/lib/ai/embedding";
import pkg from "../../package.json";
import { registerAnalyzeTools } from "./analyze-tools";
import type { McpConfig } from "./config";
import { registerPrompts } from "./prompts";
import { registerReadTools } from "./read-tools";
import { registerSearchTool } from "./search-tool";
import { registerStatusTool } from "./status-tool";

/** Everything a tool needs: the settings and the model built from them. */
export type McpContext = {
  config: McpConfig;
  model: LanguageModel;
  /** Null when the provider has no embedding model (Anthropic): keyword search only. */
  embedder?: Embedder | null;
};

export const SERVER_INSTRUCTIONS = `Fortunately checks how well the user's CV fits job postings.
Every verdict is backed by a numbered line of the user's CV: quote those lines, never invent evidence.
The postings and CV are the ones the user keeps in the Fortunately web app.`;

/** Build the server; the transport is the caller's choice (stdio, or in-memory in tests). */
export function createServer(context: McpContext): McpServer {
  const server = new McpServer(
    { name: "fortunately", title: "Fortunately", version: pkg.version },
    { instructions: SERVER_INSTRUCTIONS },
  );
  registerReadTools(server, context);
  registerSearchTool(server, context);
  registerAnalyzeTools(server, context);
  registerStatusTool(server, context);
  registerPrompts(server);
  return server;
}
