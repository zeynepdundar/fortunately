import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { PostingCard } from "@/components/posting-card";
import { isDbEnabled } from "@/db";
import { DEFAULT_CRITERIA } from "@/lib/criteria/config";
import {
  buildPostingList,
  parsePostingSort,
  sortNewPostings,
  toEngineProfile,
  type ListedPosting,
} from "@/lib/criteria/postings-list";
import { listLatestAnalyses } from "@/lib/persistence/postings";
import { getCriteria, getProfile } from "@/lib/persistence/profile";
import { readWorkspaceId } from "@/lib/persistence/workspace";
import { PostingSearch } from "./posting-search";
import { SortSelect } from "./sort-select";
import { Page } from "@/components/page";

export const metadata: Metadata = { title: "Job postings — Fortunately" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const CARD =
  "flex flex-col gap-6 rounded-2xl border border-neutral-200 p-5 sm:p-6 dark:border-neutral-800";

export default function PostingsPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  return (
    <Page>
      <Suspense
        fallback={
          <div className={CARD}>
            <Header exportable={false} />
            <div className="h-80 animate-pulse rounded-lg bg-neutral-100 dark:bg-neutral-900" />
          </div>
        }
      >
        <PostingsLoader searchParams={searchParams} />
      </Suspense>
    </Page>
  );
}

function Header({ exportable }: { exportable: boolean }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
          Job postings
        </h1>
        <p className="mt-1.5 text-neutral-600 dark:text-neutral-400">
          New jobs ranked by how well your CV matches their requirements.
        </p>
      </div>
      {exportable && (
        <a
          href="/api/export"
          download
          className="inline-flex items-center gap-2 rounded-lg border border-neutral-200 px-4 py-2.5 text-sm font-medium hover:border-neutral-400 dark:border-neutral-700 dark:hover:border-neutral-500"
        >
          <DownloadIcon />
          Export to Excel
        </a>
      )}
    </div>
  );
}

function DownloadIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="size-4"
    >
      <path d="M10 3v9m-3.5-3.5L10 12l3.5-3.5M4 14.5V16a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1v-1.5" />
    </svg>
  );
}

/** The heading of New postings, In progress and Closed: one style, with the count. */
function SectionHeading({
  id,
  count,
  children,
}: {
  id: string;
  count: number;
  children: string;
}) {
  return (
    <h2 id={id} className="text-lg font-semibold">
      {children}{" "}
      <span className="font-normal text-neutral-500 tabular-nums dark:text-neutral-400">
        ({count})
      </span>
    </h2>
  );
}

function Section({
  title,
  postings,
  open = true,
}: {
  title: string;
  postings: ListedPosting[];
  open?: boolean;
}) {
  if (postings.length === 0) return null;
  const list = (
    <ol>
      {postings.map((p) => (
        <PostingCard key={p.analysis.analysisId} posting={p} />
      ))}
    </ol>
  );
  if (open) return list;
  return (
    <details className="group">
      <summary className="cursor-pointer text-sm font-medium text-neutral-600 dark:text-neutral-400">
        {title} ({postings.length})
      </summary>
      <div className="mt-3">{list}</div>
    </details>
  );
}

async function PostingsLoader({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  // Always per request: depends on the visitor's cookie and the runtime DATABASE_URL.
  await connection();
  if (!isDbEnabled()) {
    return (
      <div className={CARD}>
        <Header exportable={false} />
        <p
          role="status"
          className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-950 dark:text-amber-200"
        >
          The postings list reads saved analyses from Postgres. Set{" "}
          <code className="font-mono text-xs">DATABASE_URL</code> to use it.
        </p>
      </div>
    );
  }

  const workspaceId = await readWorkspaceId();
  const [analyses, profile, criteria] = workspaceId
    ? await Promise.all([
        listLatestAnalyses(workspaceId),
        getProfile(workspaceId),
        getCriteria(workspaceId),
      ])
    : [[], null, null];

  if (analyses.length === 0) {
    return (
      <div className={CARD}>
        <Header exportable={false} />
        <p
          role="status"
          className="rounded-lg border border-dashed border-neutral-300 p-10 text-center text-sm text-neutral-500 dark:border-neutral-700 dark:text-neutral-400"
        >
          No postings yet.{" "}
          <Link href="/analyze" className="font-medium underline">
            Analyze your first posting
          </Link>
          .
        </p>
      </div>
    );
  }

  const sort = parsePostingSort((await searchParams).sort);
  const list = sortNewPostings(
    buildPostingList(
      analyses,
      toEngineProfile(profile),
      criteria?.config ?? DEFAULT_CRITERIA,
    ),
    sort,
  );

  const preferencesLine = (
    <p className="text-xs text-neutral-500 dark:text-neutral-400">
      {list.shown.length} shown · {list.belowThreshold.length} below threshold ·{" "}
      {list.filteredOut.length} filtered out · using{" "}
      {criteria && !criteria.isDefault
        ? "your preferences"
        : "the default preferences"}{" "}
      ·{" "}
      <Link href="/profile/preferences" className="underline">
        Adjust
      </Link>
      .{" "}
      {!profile && (
        <>
          <Link href="/profile" className="underline">
            Fill in your profile
          </Link>{" "}
          to check years, countries and relocation.
        </>
      )}
    </p>
  );

  return (
    <div className={CARD}>
      <Header exportable />
      <PostingSearch />
      <section
        aria-labelledby="new-postings"
        className="flex flex-col gap-3 border-t border-neutral-200 pt-6 dark:border-neutral-800"
      >
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <SectionHeading id="new-postings" count={list.toDecide}>
            New postings
          </SectionHeading>
          {list.toDecide > 1 && <SortSelect value={sort} />}
        </div>
        {list.toDecide === 0 ? (
          <p className="text-sm text-neutral-500 dark:text-neutral-400">
            Nothing to decide.{" "}
            <Link href="/analyze" className="font-medium underline">
              Analyze a new posting
            </Link>
            .
          </p>
        ) : (
          <>
            {preferencesLine}
            {list.shown.length === 0 && (
              <p className="text-sm text-neutral-500 dark:text-neutral-400">
                No posting passes your filters right now.
              </p>
            )}
            <Section title="Shown" postings={list.shown} />
            <Section
              title="Below threshold"
              postings={list.belowThreshold}
              open={false}
            />
            <Section
              title="Filtered out"
              postings={list.filteredOut}
              open={false}
            />
          </>
        )}
      </section>

      {list.inProgress.length > 0 && (
        <section
          aria-labelledby="in-progress"
          className="flex flex-col gap-3 border-t border-neutral-200 pt-6 dark:border-neutral-800"
        >
          <SectionHeading id="in-progress" count={list.inProgress.length}>
            In progress
          </SectionHeading>
          <Section title="In progress" postings={list.inProgress} />
        </section>
      )}

      {list.closed.length > 0 && (
        <section
          aria-labelledby="closed"
          className="flex flex-col gap-3 border-t border-neutral-200 pt-6 dark:border-neutral-800"
        >
          <SectionHeading id="closed" count={list.closed.length}>
            Closed
          </SectionHeading>
          <Section title="Closed" postings={list.closed} />
        </section>
      )}
    </div>
  );
}
