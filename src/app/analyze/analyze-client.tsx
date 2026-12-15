"use client";

import { useObject } from "@ai-sdk/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { FactsBar } from "@/components/facts-bar";
import { RequirementRow } from "@/components/requirement-row";
import { needsApiKey } from "@/lib/ai/provider-id";
import {
  cleanFacts,
  cleanPartialRequirements,
  partialRequirementsFromModel,
} from "@/lib/extraction";
import {
  ANALYSIS_ID_HEADER,
  ExtractRequest,
  KEY_HEADER,
} from "@/lib/api/extract-contract";
import { errorMessage, isProviderDisabled } from "@/lib/api/error-message";
import type { SamplePosting } from "@/lib/samples";
import { CheckedMatches, ModelExtraction } from "@/lib/schemas";
import { useHydrated } from "@/lib/use-hydrated";
import { useSettings } from "@/stores/settings";
import { Page } from "@/components/page";

/**
 * Next keeps this page alive (hidden) across navigations. Coming back through a link
 * or the menu after an analysis has finished starts a fresh form: the result already
 * has its own page. A running analysis, a draft and browser Back are left as they were.
 */
export function AnalyzeClient({ samples }: { samples: SamplePosting[] }) {
  // Changes on link/menu navigations to this page, not on Back/Forward.
  const { bfcacheId } = useRouter();
  const [finished, setFinished] = useState(false);
  const [seenId, setSeenId] = useState(bfcacheId);
  const [formKey, setFormKey] = useState(bfcacheId);
  if (bfcacheId !== seenId) {
    setSeenId(bfcacheId);
    if (finished) {
      setFormKey(bfcacheId);
      setFinished(false);
    }
  }
  return (
    <AnalyzeForm
      key={formKey}
      samples={samples}
      onFinishedChange={setFinished}
    />
  );
}

function AnalyzeForm({
  samples,
  onFinishedChange,
}: {
  samples: SamplePosting[];
  /** true once a submitted analysis is done and the posting text is unchanged since. */
  onFinishedChange: (finished: boolean) => void;
}) {
  const [posting, setPosting] = useState("");
  const [inputError, setInputError] = useState<string | null>(null);
  const [firstItemMs, setFirstItemMs] = useState<number | null>(null);
  const startedAt = useRef<number | null>(null);
  const [submittedPosting, setSubmittedPosting] = useState("");
  const [analysisId, setAnalysisId] = useState<string | null>(null);
  const analysisIdRef = useRef<string | null>(null);

  // Settings live in sessionStorage, so read them only after hydration.
  const hydrated = useHydrated();
  const { provider, modelId, apiKey, thinking } = useSettings();
  const configured =
    hydrated &&
    modelId.length > 0 &&
    (!needsApiKey(provider) || apiKey.length > 0);

  const { object, submit, isLoading, stop, error, clear } = useObject({
    api: "/api/extract",
    schema: ModelExtraction,
    headers: (): Record<string, string> => {
      const key = useSettings.getState().apiKey;
      return key ? { [KEY_HEADER]: key } : {};
    },
    // Read the saved analysis id from the response headers.
    fetch: async (input, init) => {
      const response = await fetch(input, init);
      const id = response.headers.get(ANALYSIS_ID_HEADER);
      analysisIdRef.current = id;
      setAnalysisId(id);
      return response;
    },
    // Once requirements are saved, match them against the profile CV.
    onFinish: ({ object: finished, error: finishError }) => {
      const id = analysisIdRef.current;
      if (finishError || !finished || !id) return;
      const s = useSettings.getState();
      matching.submit({
        analysisId: id,
        provider: s.provider,
        modelId: s.modelId,
        thinking: s.thinking,
      });
    },
  });

  const matching = useObject({
    api: "/api/match",
    schema: CheckedMatches,
    headers: (): Record<string, string> => {
      const key = useSettings.getState().apiKey;
      return key ? { [KEY_HEADER]: key } : {};
    },
  });
  const matchObject = matching.object;
  const matchByIndex = useMemo(() => {
    const map = new Map<
      number,
      NonNullable<NonNullable<typeof matchObject>["matches"]>[number]
    >();
    for (const m of matchObject?.matches ?? []) {
      if (m && typeof m.requirementIndex === "number")
        map.set(m.requirementIndex, m);
    }
    return map;
  }, [matchObject]);
  const verdictCounts = useMemo(() => {
    const counts = { met: 0, partial: 0, missing: 0 };
    for (const m of matchByIndex.values()) if (m?.verdict) counts[m.verdict]++;
    return counts;
  }, [matchByIndex]);

  const requirements = useMemo(
    () =>
      cleanPartialRequirements(
        partialRequirementsFromModel(object),
        submittedPosting,
      ),
    [object, submittedPosting],
  );
  const mustCount = requirements.filter((r) => r?.kind === "must").length;
  const niceCount = requirements.filter((r) => r?.kind === "nice").length;

  useEffect(() => {
    if (
      firstItemMs === null &&
      startedAt.current !== null &&
      requirements[0]?.text
    ) {
      setFirstItemMs(performance.now() - startedAt.current);
    }
  }, [requirements, firstItemMs]);

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = ExtractRequest.safeParse({
      posting,
      provider,
      modelId,
      thinking,
    });
    if (!parsed.success) {
      setInputError(parsed.error.issues[0]?.message ?? "Invalid input.");
      return;
    }
    setInputError(null);
    setFirstItemMs(null);
    clear();
    startedAt.current = performance.now();
    setSubmittedPosting(parsed.data.posting);
    setAnalysisId(null);
    analysisIdRef.current = null;
    matching.clear();
    submit(parsed.data);
  }

  const finished =
    submittedPosting !== "" &&
    posting === submittedPosting &&
    !isLoading &&
    !error &&
    !matching.isLoading;
  useEffect(() => {
    onFinishedChange(finished);
  }, [finished, onFinishedChange]);

  return (
    <Page width="wide" className="grid gap-8 lg:grid-cols-2">
      <form onSubmit={onSubmit} className="flex flex-col gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Analyze a posting
          </h1>
          <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">
            Paste a job posting or start from a sample.
          </p>
        </div>

        <label className="flex flex-col gap-1.5 text-sm">
          <span className="font-medium">Sample postings</span>
          <select
            className="rounded-md border border-neutral-300 bg-transparent px-3 py-2 dark:border-neutral-700"
            defaultValue=""
            onChange={(e) => {
              const sample = samples.find((s) => s.id === e.target.value);
              if (sample) setPosting(sample.body);
            }}
          >
            <option value="" disabled>
              Choose a sample…
            </option>
            {samples.map((s) => (
              <option key={s.id} value={s.id}>
                {s.title}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-1 flex-col gap-1.5 text-sm">
          <span className="font-medium">Job posting</span>
          <textarea
            value={posting}
            onChange={(e) => setPosting(e.target.value)}
            placeholder="Paste the full job posting here…"
            className="min-h-80 flex-1 rounded-md border border-neutral-300 bg-transparent p-3 font-mono text-xs leading-relaxed dark:border-neutral-700"
          />
        </label>

        {hydrated && !configured && (
          <p
            role="alert"
            className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-950 dark:text-amber-200"
          >
            Add a model (and an API key, unless you use Ollama) in{" "}
            <Link href="/settings" className="font-medium underline">
              Settings
            </Link>{" "}
            to run an analysis.
          </p>
        )}
        {inputError && (
          <p role="alert" className="text-sm text-rose-600">
            {inputError}
          </p>
        )}

        <div className="flex gap-2">
          <button
            type="submit"
            disabled={!configured || isLoading}
            className="rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-40 dark:bg-white dark:text-neutral-900"
          >
            {isLoading ? "Extracting…" : "Extract requirements"}
          </button>
          {isLoading && (
            <button
              type="button"
              onClick={() => stop()}
              className="rounded-md border border-neutral-300 px-4 py-2 text-sm dark:border-neutral-700"
            >
              Stop
            </button>
          )}
        </div>
      </form>

      <section
        aria-labelledby="requirements-heading"
        className="flex flex-col gap-3"
      >
        <div className="flex items-baseline justify-between gap-4">
          <h2 id="requirements-heading" className="text-lg font-semibold">
            Requirements
          </h2>
          <p
            className="text-xs text-neutral-500 tabular-nums dark:text-neutral-400"
            aria-live="polite"
          >
            {mustCount} must · {niceCount} nice
            {firstItemMs !== null &&
              ` · first item in ${(firstItemMs / 1000).toFixed(1)} s`}
          </p>
        </div>

        {object?.facts && (
          <div className="rounded-lg border border-neutral-200 px-3 py-2.5 dark:border-neutral-800">
            {object.facts.title && (
              <p className="mb-1 text-sm font-semibold">{object.facts.title}</p>
            )}
            <FactsBar facts={cleanFacts(object.facts)} />
          </div>
        )}

        {error && (
          <p
            role="alert"
            className="rounded-md bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-950 dark:text-rose-300"
          >
            {errorMessage(error)}{" "}
            {isProviderDisabled(error) && (
              <Link href="/settings" className="font-medium underline">
                Open Settings
              </Link>
            )}
          </p>
        )}

        {requirements.length > 0 ? (
          <ol className="rounded-lg border border-neutral-200 px-3 dark:border-neutral-800">
            {requirements.map((item, i) => (
              <RequirementRow
                key={i}
                index={i}
                item={item}
                match={matchByIndex.get(i)}
              />
            ))}
          </ol>
        ) : (
          <div className="flex flex-1 items-center justify-center rounded-lg border border-dashed border-neutral-300 p-10 text-center text-sm text-neutral-500 dark:border-neutral-700 dark:text-neutral-400">
            {isLoading
              ? "Reading the posting…"
              : "Requirements will stream in here."}
          </div>
        )}
        {(matching.isLoading || matching.object || matching.error) && (
          <div className="text-sm" aria-live="polite">
            {matching.isLoading && (
              <p className="text-neutral-500 dark:text-neutral-400">
                Matching against your CV…
              </p>
            )}
            {!matching.isLoading && matching.object && (
              <p className="text-neutral-600 tabular-nums dark:text-neutral-400">
                CV match: {verdictCounts.met} met · {verdictCounts.partial}{" "}
                partial · {verdictCounts.missing} missing
              </p>
            )}
            {matching.error && (
              <p role="alert" className="text-amber-800 dark:text-amber-300">
                {errorMessage(matching.error)}{" "}
                {matching.error.message.includes("no_cv") && (
                  <Link href="/profile" className="font-medium underline">
                    Open Profile
                  </Link>
                )}
                {isProviderDisabled(matching.error) && (
                  <Link href="/settings" className="font-medium underline">
                    Open Settings
                  </Link>
                )}
              </p>
            )}
          </div>
        )}
        {analysisId &&
          !isLoading &&
          !error &&
          !matching.isLoading &&
          requirements.length > 0 && (
            <p className="text-sm text-neutral-600 dark:text-neutral-400">
              Saved.{" "}
              <Link
                href={`/analyses/${analysisId}`}
                className="font-medium underline"
              >
                Open the permanent result
              </Link>
            </p>
          )}
      </section>
    </Page>
  );
}
