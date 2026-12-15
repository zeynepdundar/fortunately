"use client";

import { useObject } from "@ai-sdk/react";
import type { DeepPartial } from "ai";
import { useRouter } from "next/navigation";
import { createContext, useContext, useMemo } from "react";
import { RequirementRow } from "@/components/requirement-row";
import { KEY_HEADER } from "@/lib/api/extract-contract";
import {
  CheckedMatches,
  type CheckedMatch,
  type Requirement,
} from "@/lib/schemas";
import { useSettings } from "@/stores/settings";

type LiveMatch = DeepPartial<CheckedMatch>;

type LiveMatches = {
  start: () => void;
  isLoading: boolean;
  error: Error | undefined;
  /** Requirements with a verdict so far. */
  done: number;
  /** Streamed matches by requirement index; null before a match was started here. */
  byIndex: Map<number, LiveMatch> | null;
};

const LiveMatchesContext = createContext<LiveMatches | null>(null);

export function useLiveMatches(): LiveMatches {
  const value = useContext(LiveMatchesContext);
  if (!value) throw new Error("useLiveMatches needs a LiveMatchesProvider");
  return value;
}

/**
 * One CV match run for a saved analysis, shared by the Match button and the
 * requirement list, so verdicts appear in the rows as they stream in.
 */
export function LiveMatchesProvider({
  analysisId,
  children,
}: {
  analysisId: string;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const matching = useObject({
    api: "/api/match",
    schema: CheckedMatches,
    headers: (): Record<string, string> => {
      const key = useSettings.getState().apiKey;
      return key ? { [KEY_HEADER]: key } : {};
    },
    // The match summary and counts are rendered on the server: reload them.
    onFinish: ({ error }) => {
      if (!error) router.refresh();
    },
  });

  const { object, isLoading, error, submit } = matching;
  const value = useMemo<LiveMatches>(() => {
    const started = isLoading || object !== undefined;
    const byIndex = started ? new Map<number, LiveMatch>() : null;
    let done = 0;
    for (const m of object?.matches ?? []) {
      if (!m || typeof m.requirementIndex !== "number") continue;
      byIndex?.set(m.requirementIndex, m);
      if (m.verdict) done++;
    }
    return {
      start: () => {
        const s = useSettings.getState();
        submit({
          analysisId,
          provider: s.provider,
          modelId: s.modelId,
          thinking: s.thinking,
        });
      },
      isLoading,
      error,
      done,
      byIndex,
    };
  }, [analysisId, object, isLoading, error, submit]);

  return (
    <LiveMatchesContext.Provider value={value}>
      {children}
    </LiveMatchesContext.Provider>
  );
}

/**
 * The requirement rows. While a match runs here, each row shows its streamed
 * verdict (none yet = still being checked); otherwise the stored one.
 */
export function LiveRequirementList({
  requirements,
  stored,
  yearsOfExperience,
}: {
  requirements: Requirement[];
  stored: (CheckedMatch | null | undefined)[];
  yearsOfExperience: number | null;
}) {
  const { byIndex } = useLiveMatches();
  return (
    <ol className="rounded-lg border border-neutral-200 px-3 dark:border-neutral-800">
      {requirements.map((item, i) => (
        <RequirementRow
          key={i}
          index={i}
          item={item}
          match={byIndex ? byIndex.get(i) : (stored[i] ?? undefined)}
          yearsOfExperience={yearsOfExperience}
        />
      ))}
    </ol>
  );
}
