import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { PostingCard } from "@/components/posting-card";
import { isDbEnabled } from "@/db";
import { DEFAULT_CRITERIA } from "@/lib/criteria/config";
import {
  buildPostingList,
  toEngineProfile,
  type ListedPosting,
} from "@/lib/criteria/postings-list";
import { listLatestAnalyses } from "@/lib/persistence/postings";
import { getCriteria, getProfile } from "@/lib/persistence/profile";
import { readWorkspaceId } from "@/lib/persistence/workspace";
import { PostingSearch } from "./posting-search";
import { Page } from "@/components/page";

export const metadata: Metadata = { title: "Job postings — Fortunately" };

export default function PostingsPage() {
  return (
    <Page>
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Job postings</h1>
        <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">
          New postings ranked by how many must-haves your CV proves, then the
          ones you applied to and the ones you closed.
        </p>
      </div>
      <Suspense
        fallback={
          <div className="h-96 animate-pulse rounded-lg bg-neutral-100 dark:bg-neutral-900" />
        }
      >
        <PostingsLoader />
      </Suspense>
    </Page>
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
    <ol className="rounded-lg border border-neutral-200 px-3 dark:border-neutral-800">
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

async function PostingsLoader() {
  // Always per request: depends on the visitor's cookie and the runtime DATABASE_URL.
  await connection();
  if (!isDbEnabled()) {
    return (
      <p
        role="status"
        className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-950 dark:text-amber-200"
      >
        The postings list reads saved analyses from Postgres. Set{" "}
        <code className="font-mono text-xs">DATABASE_URL</code> to use it.
      </p>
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
    );
  }

  const list = buildPostingList(
    analyses,
    toEngineProfile(profile),
    criteria?.config ?? DEFAULT_CRITERIA,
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
    <div className="flex flex-col gap-8">
      <PostingSearch />
      <a
        href="/api/export"
        download
        className="w-fit rounded-md border border-neutral-300 px-3 py-1.5 text-sm font-medium dark:border-neutral-700"
      >
        Download Excel
      </a>
      <section aria-labelledby="to-decide" className="flex flex-col gap-3">
        <h2 id="to-decide" className="text-lg font-semibold">
          To decide{" "}
          <span className="font-normal text-neutral-500 tabular-nums dark:text-neutral-400">
            ({list.toDecide})
          </span>
        </h2>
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
        <section aria-labelledby="in-progress" className="flex flex-col gap-3">
          <h2 id="in-progress" className="text-lg font-semibold">
            In progress{" "}
            <span className="font-normal text-neutral-500 tabular-nums dark:text-neutral-400">
              ({list.inProgress.length})
            </span>
          </h2>
          <Section title="In progress" postings={list.inProgress} />
        </section>
      )}

      <Section title="Closed" postings={list.closed} open={false} />
    </div>
  );
}
