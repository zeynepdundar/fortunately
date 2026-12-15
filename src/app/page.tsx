import Link from "next/link";
import { HowItWorks } from "@/components/how-it-works";
import { DEFAULT_CRITERIA } from "@/lib/criteria/config";
import { evaluatePosting } from "@/lib/criteria/engine";
import { loadSampleResults, SAMPLE_PROFILE } from "@/lib/sample-results";
import { Page } from "@/components/page";
import { REPO_URL as REPO } from "@/lib/report-issue";

const STEPS = [
  {
    title: "Paste a posting",
    start: 0,
    body: "Must-haves, nice-to-haves, years.",
  },
  {
    title: "Match it to your CV",
    start: 13.5,
    body: "Every verdict cites a CV line.",
  },
  {
    title: "Decide and track",
    start: 18,
    body: "Ranked, filtered, tracked.",
  },
] as const;

const SECONDARY_BUTTON =
  "rounded-md border border-neutral-300 px-4 py-2 text-sm font-medium dark:border-neutral-700";

export default async function Home() {
  const samples = await loadSampleResults();

  return (
    <Page spacious className="flex flex-col gap-16">
      <section className="flex flex-col gap-6">
        <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">
          Turn every &ldquo;Unfortunately&rdquo; into a
          &ldquo;Fortunately&rdquo;.
        </h1>
        <p className="max-w-xl text-lg text-neutral-600 dark:text-neutral-400">
          Paste a job posting. See every requirement, matched to your CV with
          the exact line that proves it, and the gaps worth closing.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <Link
            href="/analyze"
            className="rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white dark:bg-white dark:text-neutral-900"
          >
            Analyze a posting
          </Link>
          {samples.length > 0 && (
            <a href="#samples" className={SECONDARY_BUTTON}>
              Try a sample
            </a>
          )}
        </div>
      </section>

      {samples.length > 0 && (
        <section
          id="samples"
          aria-labelledby="samples-heading"
          className="flex scroll-mt-8 flex-col gap-3"
        >
          <div>
            <h2 id="samples-heading" className="text-lg font-semibold">
              Try a sample
            </h2>
            <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">
              Fictional postings matched against a fictional CV, analysed ahead
              of time. No key, no sign-up.
            </p>
          </div>
          <ul className="grid gap-2 sm:grid-cols-2">
            {samples.map((s) => {
              const { match } = evaluatePosting(
                {
                  facts: s.extraction.facts,
                  requirements: s.extraction.requirements,
                  matches: s.matches,
                },
                SAMPLE_PROFILE,
                DEFAULT_CRITERIA,
              );
              const place = [
                s.extraction.facts.city,
                s.extraction.facts.country,
              ]
                .filter(Boolean)
                .join(", ");
              return (
                <li key={s.id}>
                  <Link
                    href={`/samples/${s.id}`}
                    className="flex h-full items-start justify-between gap-3 rounded-lg border border-neutral-200 p-3 hover:border-neutral-400 dark:border-neutral-800 dark:hover:border-neutral-600"
                  >
                    <span className="min-w-0">
                      <span className="block text-sm font-medium">
                        {s.extraction.facts.title ?? s.id}
                      </span>
                      <span className="block text-xs text-neutral-500 dark:text-neutral-400">
                        {[s.extraction.facts.company, place || "Remote"]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="block text-sm font-semibold tabular-nums">
                        {match.must.met}/{match.must.total}
                      </span>
                      <span className="block text-xs text-neutral-500 dark:text-neutral-400">
                        must-haves
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section aria-labelledby="how-heading" className="flex flex-col gap-4">
        <h2 id="how-heading" className="text-lg font-semibold">
          How it works
        </h2>
        <HowItWorks
          steps={STEPS}
          src="/demo.mp4"
          poster="/demo-poster.jpg"
          label="Screen recording: a sample posting is analysed, its requirements stream in, they are matched to a CV and the result page shows 3 of 6 must-haves met with the cited CV lines."
        />
      </section>

      <section
        aria-labelledby="open-heading"
        className="flex flex-col gap-3 border-t border-neutral-200 pt-8 dark:border-neutral-800"
      >
        <h2 id="open-heading" className="text-lg font-semibold">
          Open source, your keys
        </h2>
        <p className="max-w-xl text-sm text-neutral-600 dark:text-neutral-400">
          MIT licensed. Bring your own Anthropic or OpenAI key, kept in this tab
          only, or run it locally with Ollama so your CV never leaves your
          machine.
        </p>
        <div className="flex flex-wrap gap-3">
          <a href={REPO} className={SECONDARY_BUTTON}>
            View on GitHub
          </a>
          <a href={`${REPO}#getting-started`} className={SECONDARY_BUTTON}>
            Run it yourself
          </a>
        </div>
      </section>
    </Page>
  );
}
