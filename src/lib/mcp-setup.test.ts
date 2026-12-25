import { describe, expect, it } from "vitest";
import { claudeCodeCommand, mcpServersJson, shellQuote } from "./mcp-setup";

const input = {
  workspaceId: "decce6ef-4ec0-488c-87e7-d051de74d428",
  projectDir: "/Users/me/git clones/fortunately",
};

describe("MCP setup", () => {
  it("gives Claude Desktop and Cursor a server that runs pnpm mcp in the project", () => {
    expect(JSON.parse(mcpServersJson(input))).toEqual({
      mcpServers: {
        fortunately: {
          command: "pnpm",
          args: [
            "--silent",
            "--dir",
            "/Users/me/git clones/fortunately",
            "mcp",
          ],
          env: { FORTUNATELY_WORKSPACE_ID: input.workspaceId },
        },
      },
    });
  });

  it("gives Claude Code one command with the path quoted", () => {
    expect(claudeCodeCommand(input)).toBe(
      "claude mcp add --transport stdio --env FORTUNATELY_WORKSPACE_ID=decce6ef-4ec0-488c-87e7-d051de74d428 fortunately -- pnpm --silent --dir '/Users/me/git clones/fortunately' mcp",
    );
  });

  it("quotes only what a shell would split", () => {
    expect(shellQuote("/srv/fortunately")).toBe("/srv/fortunately");
    expect(shellQuote("/tmp/it's here")).toBe(`'/tmp/it'\\''s here'`);
  });
});
