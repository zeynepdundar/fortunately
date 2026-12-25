import type { ReactNode } from "react";
import { CopyButton } from "./copy-button";
import { isDbEnabled } from "@/db";
import { DEFAULT_MODEL } from "@/lib/ai/models";
import { claudeCodeCommand, mcpServersJson } from "@/lib/mcp-setup";
import { readWorkspaceId } from "@/lib/persistence/workspace";

const SELF_HOST_URL =
  "https://github.com/zeynepdundar/fortunately#getting-started";

const note =
  "rounded-md bg-neutral-50 px-3 py-2 text-sm text-neutral-600 dark:bg-neutral-900 dark:text-neutral-400";
const code =
  "rounded-md bg-neutral-100 p-3 font-mono whitespace-pre-wrap break-all text-xs leading-relaxed dark:bg-neutral-900";

/** Settings card: what to paste into Claude Desktop, Claude Code or Cursor. */
export async function McpCard() {
  return (
    <section
      aria-labelledby="mcp-heading"
      className="flex flex-col gap-4 border-t border-neutral-200 pt-8 dark:border-neutral-800"
    >
      <div>
        <h2 id="mcp-heading" className="text-lg font-semibold tracking-tight">
          Use from Claude or Cursor
        </h2>
        <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">
          Fortunately&apos;s MCP server lets Claude Desktop, Claude Code or
          Cursor check postings against your CV and save them here. It runs on
          your computer, next to this app.
        </p>
      </div>
      <McpSetup />
    </section>
  );
}

async function McpSetup() {
  // A hosted deployment's database and folder are not on the visitor's computer.
  if (process.env.VERCEL) {
    return (
      <p className={note}>
        The MCP server runs where Fortunately&apos;s database is.{" "}
        <a
          href={SELF_HOST_URL}
          className="underline"
          target="_blank"
          rel="noreferrer"
        >
          Run Fortunately on your machine
        </a>{" "}
        to use it.
      </p>
    );
  }
  if (!isDbEnabled()) {
    return (
      <p className={note}>
        The MCP server works with your saved postings and CV, so it needs the
        database: set <code className="font-mono text-xs">DATABASE_URL</code>{" "}
        and restart the app.
      </p>
    );
  }
  const workspaceId = await readWorkspaceId();
  if (!workspaceId) {
    return (
      <p className={note}>
        Analyse a posting or save your profile first: that creates the workspace
        the MCP server uses.
      </p>
    );
  }

  const input = { workspaceId, projectDir: process.cwd() };
  return (
    <div className="flex flex-col gap-5">
      <Field
        id="mcp-workspace-id"
        label="Your workspace id"
        copy={workspaceId}
        help="Keeps the MCP server on your postings and CV. Treat it like a password: anyone with it and the database can read them."
      >
        <code id="mcp-workspace-id" className="font-mono text-sm">
          {workspaceId}
        </code>
      </Field>

      <Field
        id="mcp-json"
        label="Claude Desktop and Cursor"
        copy={mcpServersJson(input)}
        help={
          <>
            Claude Desktop: Settings → Developer → Edit Config, add this to{" "}
            <code className="font-mono">claude_desktop_config.json</code> and
            restart. Cursor: add it to{" "}
            <code className="font-mono">~/.cursor/mcp.json</code>.
          </>
        }
      >
        <pre id="mcp-json" className={code}>
          {mcpServersJson(input)}
        </pre>
      </Field>

      <Field
        id="mcp-claude-code"
        label="Claude Code"
        copy={claudeCodeCommand(input)}
        help="Run it in a terminal."
      >
        <pre id="mcp-claude-code" className={code}>
          {claudeCodeCommand(input)}
        </pre>
      </Field>

      <p className={note}>
        It uses Ollama with{" "}
        <code className="font-mono text-xs">{DEFAULT_MODEL.ollama}</code> and
        the folder above, where it reads{" "}
        <code className="font-mono text-xs">.env.local</code>. To use another
        model, add{" "}
        <code className="font-mono text-xs">FORTUNATELY_PROVIDER</code> and{" "}
        <code className="font-mono text-xs">FORTUNATELY_MODEL</code> to{" "}
        <code className="font-mono text-xs">env</code>. It runs from a clone of
        Fortunately with its own database: with Docker Compose the database is
        not reachable from your computer. More in the README.
      </p>
    </div>
  );
}

function Field({
  id,
  label,
  copy,
  help,
  children,
}: {
  /** The id of the element that shows the copied text. */
  id: string;
  label: string;
  copy: string;
  help: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5 text-sm">
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-medium">{label}</h3>
        <CopyButton text={copy} label={label} targetId={id} />
      </div>
      {children}
      <p className="text-xs text-neutral-500 dark:text-neutral-400">{help}</p>
    </div>
  );
}
