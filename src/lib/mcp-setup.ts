/**
 * How an MCP client starts Fortunately's server: `pnpm --silent mcp` in the project
 * folder, with the workspace whose postings and CV it should use.
 */
export type McpSetupInput = {
  workspaceId: string;
  /** The folder Fortunately is cloned in: pnpm reads .env.local from there. */
  projectDir: string;
};

const ARGS = (projectDir: string) => ["--silent", "--dir", projectDir, "mcp"];

/** The "mcpServers" entry for Claude Desktop and Cursor, as pretty JSON. */
export function mcpServersJson({ workspaceId, projectDir }: McpSetupInput) {
  return JSON.stringify(
    {
      mcpServers: {
        fortunately: {
          command: "pnpm",
          args: ARGS(projectDir),
          env: { FORTUNATELY_WORKSPACE_ID: workspaceId },
        },
      },
    },
    null,
    2,
  );
}

/** Quote for a POSIX shell when needed: paths often have spaces. */
export function shellQuote(value: string) {
  return /^[\w@%+=:,./-]+$/.test(value)
    ? value
    : `'${value.replaceAll("'", `'\\''`)}'`;
}

/** The one-line `claude mcp add` command for Claude Code. */
export function claudeCodeCommand({ workspaceId, projectDir }: McpSetupInput) {
  return [
    "claude mcp add --transport stdio",
    `--env FORTUNATELY_WORKSPACE_ID=${workspaceId}`,
    "fortunately --",
    "pnpm",
    ...ARGS(projectDir).map(shellQuote),
  ].join(" ");
}
