"use client";

import Link from "next/link";
import { useId, useState, type FormEvent } from "react";
import { ApplicationStatus, STATUS_LABEL } from "@/lib/application-status";
import { KEY_HEADER } from "@/lib/api/extract-contract";
import type { SearchResponse } from "@/lib/api/search-contract";
import { useSettings } from "@/stores/settings";

type State =
  | { kind: "idle" }
  | { kind: "searching" }
  | { kind: "done"; query: string; result: SearchResponse }
  | { kind: "error"; message: string };

const EXAMPLES = ["relocation or visa support", "Kubernetes", "design systems"];

/**
 * Search the saved postings by meaning and by keyword. Shows the matching passages as
 * they are: a passage matches the topic, and can still say no ("we cannot offer
 * relocation"), so the reader sees the words, not a verdict.
 */
export function PostingSearch() {
  const [query, setQuery] = useState("");
  const [state, setState] = useState<State>({ kind: "idle" });
  const inputId = useId();
  const hintId = useId();

  async function search(text: string) {
    const q = text.trim();
    if (!q) return;
    setState({ kind: "searching" });
    const { provider, apiKey } = useSettings.getState();
    try {
      const res = await fetch("/api/search", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(apiKey ? { [KEY_HEADER]: apiKey } : {}),
        },
        body: JSON.stringify({ query: q, provider }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as {
          message?: string;
        } | null;
        setState({
          kind: "error",
          message: body?.message ?? "Search failed. Try again.",
        });
        return;
      }
      setState({ kind: "done", query: q, result: await res.json() });
    } catch {
      setState({ kind: "error", message: "Search failed. Try again." });
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void search(query);
  }

  return (
    <section aria-labelledby="search-heading" className="flex flex-col gap-3">
      <h2 id="search-heading" className="sr-only">
        Search your postings
      </h2>
      <form
        role="search"
        onSubmit={onSubmit}
        className="flex flex-col gap-2 sm:flex-row"
      >
        <label htmlFor={inputId} className="sr-only">
          Search your postings
        </label>
        <input
          id={inputId}
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search your postings, e.g. relocation or visa support"
          aria-describedby={hintId}
          maxLength={500}
          className="min-w-0 flex-1 rounded-md border border-neutral-300 bg-transparent px-3 py-2 text-sm dark:border-neutral-700"
        />
        <button
          type="submit"
          disabled={!query.trim() || state.kind === "searching"}
          className="rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-40 dark:bg-white dark:text-neutral-900"
        >
          {state.kind === "searching" ? "Searching…" : "Search"}
        </button>
      </form>
      <p id={hintId} className="text-xs text-neutral-500 dark:text-neutral-400">
        Finds postings by meaning as well as by word: &ldquo;moving
        abroad&rdquo; finds relocation. Try{" "}
        {EXAMPLES.map((example, i) => (
          <span key={example}>
            {i > 0 && ", "}
            <button
              type="button"
              className="underline"
              onClick={() => {
                setQuery(example);
                void search(example);
              }}
            >
              {example}
            </button>
          </span>
        ))}
        .
      </p>

      <div aria-live="polite">
        {state.kind === "error" && (
          <p
            role="alert"
            className="rounded-md bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-950 dark:text-rose-300"
          >
            {state.message}
          </p>
        )}
        {state.kind === "done" && (
          <Results
            query={state.query}
            result={state.result}
            onClear={() => {
              setQuery("");
              setState({ kind: "idle" });
            }}
          />
        )}
      </div>
    </section>
  );
}

function Results({
  query,
  result,
  onClear,
}: {
  query: string;
  result: SearchResponse;
  onClear: () => void;
}) {
  const count = result.postings.length;
  return (
    <div
      className="flex flex-col gap-3 rounded-lg border border-neutral-200 p-4 dark:border-neutral-800"
      data-testid="search-results"
    >
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm font-medium">
          {count === 0
            ? `No saved posting matches “${query}”.`
            : `${count} ${count === 1 ? "posting" : "postings"} for “${query}”, best first`}
        </p>
        <button
          type="button"
          onClick={onClear}
          className="text-sm text-neutral-500 underline dark:text-neutral-400"
        >
          Clear
        </button>
      </div>

      {count > 0 && (
        <>
          <p className="text-xs text-neutral-500 dark:text-neutral-400">
            These passages match the topic; read them, as a posting can say the
            opposite (&ldquo;we cannot offer relocation&rdquo;).
          </p>
          <ol className="flex flex-col gap-4">
            {result.postings.map((p) => (
              <li key={p.analysisId} data-testid="search-hit">
                <Link
                  href={`/analyses/${p.analysisId}`}
                  className="font-medium hover:underline"
                >
                  {p.title ?? "Untitled posting"}
                </Link>
                <span className="text-sm text-neutral-600 dark:text-neutral-400">
                  {[p.company, p.country, statusLabel(p.status)]
                    .filter(Boolean)
                    .map((part) => ` · ${part}`)
                    .join("")}
                </span>
                <ul className="mt-1.5 flex flex-col gap-1.5">
                  {p.passages.map((passage) => (
                    <li
                      key={passage.id}
                      className="border-l-2 border-neutral-200 pl-3 text-sm whitespace-pre-line text-neutral-700 dark:border-neutral-700 dark:text-neutral-300"
                    >
                      {passage.kind === "requirement" && (
                        <span className="text-xs text-neutral-500 dark:text-neutral-400">
                          Requirement:{" "}
                        </span>
                      )}
                      {plain(passage.text)}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        </>
      )}

      {result.mode === "keyword" && (
        <p className="text-xs text-amber-800 dark:text-amber-300">
          Keyword search only: your provider has no embedding model, or it could
          not be reached. Choose Ollama or OpenAI in{" "}
          <Link href="/settings" className="underline">
            Settings
          </Link>{" "}
          to also find postings that say the same thing in other words.
        </p>
      )}
    </div>
  );
}

function statusLabel(status: string): string | null {
  const parsed = ApplicationStatus.safeParse(status);
  return parsed.success ? STATUS_LABEL[parsed.data] : null;
}

/** Postings are often pasted as Markdown: show "## Benefits" and "**Remote**" as plain text. */
function plain(text: string): string {
  return text
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/__(.+?)__/g, "$1");
}
