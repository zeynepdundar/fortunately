import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { FactsBar } from "@/components/facts-bar";
import { MatchCard } from "@/components/match-card";
import { hiddenReason, mustTexts } from "@/components/match-summary";
import { StatusSelect } from "@/components/status-select";
import { evaluatePosting, type Evaluation } from "@/lib/criteria/engine";
import { toEngineProfile } from "@/lib/criteria/postings-list";
import { LiveMatchesProvider, LiveRequirementList } from "./live-matches";
import { MatchButton } from "./match-button";
import { MATCH_PROMPT_VERSION } from "@/lib/ai/match";
import { reportIssueUrl } from "@/lib/report-issue";
import { getAnalysis } from "@/lib/persistence/analyses";
import { getCriteria, getProfile } from "@/lib/persistence/profile";
import type { PostingFacts } from "@/lib/schemas";
import { countVerdicts } from "@/lib/stored-matches";
import { readWorkspaceId } from "@/lib/persistence/workspace";
import { Page } from "@/components/page";

export const metadata: Metadata = { title: "Analysis — Fortunately" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function AnalysisPage({
  params,
  searchParams,
}: PageProps<"/analyses/[id]">) {
  return (
    <Page>
      <Suspense
        fallback={
          <div className="h-96 animate-pulse rounded-lg bg-neutral-100 dark:bg-neutral-900" />
        }
      >
        <AnalysisView params={params} searchParams={searchParams} />
      </Suspense>
    </Page>
  );
}

async function AnalysisView({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  // Set by Profile after "Add CV": the visitor already asked for a match.
  const matchOnArrival = (await searchParams).match === "1";
  if (!UUID.test(id)) notFound();
  const workspaceId = await readWorkspaceId();
  if (!workspaceId) notFound();
  const [analysis, profile, criteria] = await Promise.all([
    getAnalysis(id, workspaceId),
    getProfile(workspaceId),
    getCriteria(workspaceId),
  ]);
  if (!analysis) notFound();

  const evaluation = evaluatePosting(
    {
      facts: {
        country: analysis.country,
        relocation: analysis.relocation ?? "not_stated",
        workMode: analysis.workMode,
      },
      requirements: analysis.requirements,
      matches: analysis.matches,
    },
    toEngineProfile(profile),
    criteria.config,
  );

  const verdicts = countVerdicts(analysis.matches);
  const matched = analysis.matches.some(Boolean);
  const must = analysis.requirements.filter((r) => r.kind === "must").length;
  const nice = analysis.requirements.length - must;
  const date = new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
  }).format(analysis.createdAt);
  const runDetails = [
    analysis.model,
    analysis.promptVersion,
    analysis.latencyMs !== null && `${Math.round(analysis.latencyMs / 1000)} s`,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <>
      <div className="flex flex-col gap-2">
        <Link
          href="/analyze"
          className="text-sm text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white"
        >
          ← Analyze another posting
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h1 className="text-2xl font-semibold tracking-tight">
            {analysis.jobTitle ?? analysis.postingTitle ?? "Untitled posting"}
          </h1>
          {analysis.status === "done" && (
            <StatusSelect
              postingId={analysis.postingId}
              status={analysis.postingStatus}
            />
          )}
        </div>
        {analysis.status === "done" && (
          <FactsBar
            facts={{
              company: analysis.company,
              country: analysis.country,
              city: analysis.city,
              workMode: analysis.workMode,
              relocation: analysis.relocation ?? "not_stated",
            }}
          />
        )}
        <p className="text-xs text-neutral-500 dark:text-neutral-400">
          Analyzed {date}
        </p>
      </div>

      {analysis.status === "running" && (
        <p
          role="status"
          className="rounded-md bg-neutral-100 px-3 py-2 text-sm dark:bg-neutral-900"
        >
          Still extracting. Refresh in a moment.
        </p>
      )}
      {analysis.status === "error" && (
        <p
          role="status"
          className="rounded-md bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-950 dark:text-rose-300"
        >
          This analysis did not finish. Try it again from Analyze.
        </p>
      )}

      <LiveMatchesProvider analysisId={analysis.id}>
        {analysis.status === "done" && analysis.requirements.length > 0 && (
          <MatchSummary
            evaluation={evaluation}
            usingDefaults={criteria.isDefault}
            hasProfile={profile !== null}
            hasCv={Boolean(profile?.cv)}
            analysisId={analysis.id}
            autoStart={matchOnArrival}
            mustByVerdict={{
              missing: mustTexts(
                analysis.requirements,
                analysis.matches,
                "missing",
              ),
              partial: mustTexts(
                analysis.requirements,
                analysis.matches,
                "partial",
              ),
            }}
            facts={{ country: analysis.country, workMode: analysis.workMode }}
          />
        )}

        {analysis.requirements.length > 0 && (
          <section
            aria-labelledby="requirements-heading"
            className="flex flex-col gap-3"
          >
            <div className="flex items-baseline justify-between">
              <h2 id="requirements-heading" className="text-lg font-semibold">
                Requirements
              </h2>
              <p className="text-xs text-neutral-500 tabular-nums dark:text-neutral-400">
                {must} must · {nice} nice
                {matched &&
                  ` · CV match: ${verdicts.met} met · ${verdicts.partial} partial · ${verdicts.missing} missing`}
              </p>
            </div>
            <LiveRequirementList
              requirements={analysis.requirements}
              stored={analysis.matches}
              yearsOfExperience={profile?.yearsOfExperience ?? null}
            />
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-xs text-neutral-500 dark:text-neutral-400">
              <p>
                Something wrong or missing?{" "}
                <a
                  href={reportIssueUrl({
                    provider: analysis.provider,
                    model: analysis.model,
                    promptVersion: analysis.promptVersion,
                    matchPromptVersion: matched ? MATCH_PROMPT_VERSION : null,
                  })}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline hover:text-neutral-900 dark:hover:text-white"
                >
                  Report it
                </a>{" "}
                on GitHub. The posting and your CV are not included.
              </p>
              {/* For reports and comparing models; the trace panel is its future home. */}
              <p
                className="text-neutral-400 tabular-nums"
                title={`${analysis.provider} / ${analysis.model}`}
              >
                {runDetails}
              </p>
            </div>
          </section>
        )}
      </LiveMatchesProvider>

      <details className="rounded-lg border border-neutral-200 p-3 text-sm dark:border-neutral-800">
        <summary className="cursor-pointer font-medium">
          Original posting
        </summary>
        <pre className="mt-3 font-mono text-xs leading-relaxed whitespace-pre-wrap text-neutral-700 dark:text-neutral-300">
          {analysis.postingText}
        </pre>
      </details>
    </>
  );
}

const PRIMARY_BUTTON =
  "inline-flex rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white dark:bg-white dark:text-neutral-900";

/**
 * Must-haves met, the facts behind it and how the posting fits your preferences.
 * Before a CV match exists it only says how to get one: no score, no preferences.
 */
function MatchSummary({
  evaluation,
  usingDefaults,
  hasProfile,
  hasCv,
  mustByVerdict,
  facts,
  analysisId,
  autoStart,
}: {
  evaluation: Evaluation;
  usingDefaults: boolean;
  hasProfile: boolean;
  hasCv: boolean;
  /** Texts of the must-haves the CV does not fully prove. */
  mustByVerdict: { missing: string[]; partial: string[] };
  facts: Pick<PostingFacts, "country" | "workMode">;
  autoStart: boolean;
  analysisId: string;
}) {
  const { match } = evaluation;

  if (!match.matched) {
    return (
      <section
        aria-labelledby="match-heading"
        className="flex flex-col items-start gap-3 rounded-lg border border-neutral-200 p-4 dark:border-neutral-800"
        data-testid="match-pending"
      >
        <h2 id="match-heading" className="text-lg font-semibold">
          Your match
        </h2>
        {hasCv ? (
          <>
            <p className="text-sm text-neutral-600 dark:text-neutral-400">
              Match this posting with your CV to see how well you fit the job.
            </p>
            <MatchButton autoStart={autoStart} className={PRIMARY_BUTTON} />
          </>
        ) : (
          <>
            <p className="text-sm text-neutral-600 dark:text-neutral-400">
              Add your CV to see how well you match this job.
            </p>
            <Link
              href={`/profile?return=/analyses/${analysisId}`}
              className={PRIMARY_BUTTON}
            >
              Add CV
            </Link>
          </>
        )}
      </section>
    );
  }

  const hidden = evaluation.preferences.filter((p) => p.hidden);
  const status =
    evaluation.bucket === "filtered_out"
      ? `Hidden from Job postings because ${hidden.map((p) => hiddenReason(p, facts)).join(" and ")}`
      : evaluation.bucket === "below_threshold"
        ? `Below threshold in Job postings: ${evaluation.belowThreshold.join(", ")}`
        : `Using ${usingDefaults ? "the default preferences" : "your preferences"}`;

  return (
    <MatchCard
      evaluation={evaluation}
      mustByVerdict={mustByVerdict}
      footer={
        <>
          {status} ·{" "}
          <Link href="/profile/preferences" className="underline">
            Adjust preferences
          </Link>
          {!hasProfile && (
            <>
              {" "}
              ·{" "}
              <Link href="/profile" className="underline">
                Fill in your profile
              </Link>{" "}
              to check years, countries and relocation
            </>
          )}
        </>
      }
    />
  );
}
