"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { needsApiKey } from "@/lib/ai/provider-id";
import { errorMessage, isProviderDisabled } from "@/lib/api/error-message";
import { useHydrated } from "@/lib/use-hydrated";
import { useSettings } from "@/stores/settings";
import { useLiveMatches } from "./live-matches";

/** Starts the CV match; the verdicts stream into the requirement rows (see LiveMatchesProvider). */
export function MatchButton({
  autoStart = false,
  className,
}: {
  /** Start without a click: the visitor asked for it by adding their CV from this page. */
  autoStart?: boolean;
  className: string;
}) {
  const hydrated = useHydrated();
  const { provider, modelId, apiKey } = useSettings();
  const configured =
    hydrated &&
    modelId.length > 0 &&
    (!needsApiKey(provider) || apiKey.length > 0);

  const matching = useLiveMatches();

  const start = matching.start;

  const started = useRef(false);
  useEffect(() => {
    if (!autoStart || !configured || started.current) return;
    started.current = true;
    // Drop ?match=1 so a reload or Back does not start another match.
    window.history.replaceState(null, "", window.location.pathname);
    start();
    // start() reads the latest settings itself; run once when the page is ready.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart, configured]);

  if (hydrated && !configured) {
    return (
      <p className="text-sm text-neutral-600 dark:text-neutral-400">
        Choose a model in{" "}
        <Link href="/settings" className="font-medium underline">
          Settings
        </Link>{" "}
        to match this posting.
      </p>
    );
  }

  const done = matching.done;
  return (
    <div className="flex flex-col items-start gap-2" aria-live="polite">
      <button
        type="button"
        className={`${className} disabled:opacity-40`}
        disabled={!configured || matching.isLoading}
        onClick={start}
      >
        {matching.isLoading ? "Matching…" : "Match with my CV"}
      </button>
      {matching.isLoading && done > 0 && (
        <p className="text-xs text-neutral-500 tabular-nums dark:text-neutral-400">
          {done} requirements checked, results appear below
        </p>
      )}
      {matching.error && (
        <p role="alert" className="text-sm text-amber-800 dark:text-amber-300">
          {errorMessage(matching.error)}{" "}
          {isProviderDisabled(matching.error) && (
            <Link href="/settings" className="font-medium underline">
              Open Settings
            </Link>
          )}
        </p>
      )}
    </div>
  );
}
