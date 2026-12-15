<p align="center"><img src="public/logo.svg" width="96" height="96" alt="Fortunately logo: a wink and a checkmark"></p>

# Fortunately

> Turn every "Unfortunately" into a "Fortunately". AI job-fit copilot.

Paste a job posting. Fortunately streams out the requirements as they are extracted, matches each one to your CV with the **exact CV line that proves it**, ranks your postings by the must-haves you meet and shows which skills you miss most across them.

<p align="center"><img src="docs/demo.gif" width="800" alt="Screen recording: a sample posting is analysed, its requirements stream in, they are matched to a CV and the result page shows 3 of 6 must-haves met with the cited CV lines."></p>

**Status:** MVP in progress (target: December 2026). Live: [fortunately.vercel.app](https://fortunately.vercel.app) — bring your own key, or run it locally for free with Ollama.

## Features

- **Live requirement extraction** — must-have or nice-to-have, technologies, years of experience, plus the job's country, work mode and relocation support, rendered as they stream.
- **Evidence-backed matching** — Met / Partial / Missing per requirement, citing CV line numbers. The model only cites line numbers and the quotes are printed from your stored CV; a cited line that does not exist downgrades the verdict to Missing.
- **Your preferences** — relocation, target countries, accepted work modes and how many missing must-haves you accept. Postings are ranked by must-haves met; the rules are plain code, not a model.
- **Application tracking** — New, Applied, Interview, Offer, Rejected or Skipped per posting, so the list stays a short "to decide" queue.
- **Insights** — the must-haves you miss most, where the jobs are and how many offer relocation.
- **Excel export** — your postings and the requirements they share, grouped Missing / Partial / Met, must-haves first.
- **Evals** — 25 labelled synthetic postings scored for extraction precision, recall and F1 (below).
- **Bring your own key** — Anthropic or OpenAI. Your key stays in your browser session and is sent per request; it is never stored or logged.
- **Free local mode** — run open models with [Ollama](https://ollama.com) on your machine, no key needed.

Planned after the MVP: posting URLs as input and a trace panel per analysis.

## Eval results

The first eval run showed that the app never extracted nice-to-have requirements. Five measured prompt changes later, recall is up from 68% to 98% and nothing is invented (precision 100%). The last two changes ask for must-haves and nice-to-haves as two separate lists and tell the model which sections the posting has, so no section is skipped any more. The four requirements still missed are technologies named only in the team's duties. Earlier rows ran on the first 5 cases, the latest three on all 25.

<!-- eval:start -->

| Model    | Prompt      | Cases | F1  | Recall | Median latency |
| -------- | ----------- | ----- | --- | ------ | -------------- |
| qwen3:8b | extract-v5  | 5     | 81% | 68%    | 43 s           |
| qwen3:8b | extract-v6  | 5     | 92% | 85%    | 65 s           |
| qwen3:8b | extract-v7  | 5     | 92% | 85%    | 70 s           |
| qwen3:8b | extract-v8  | 25    | 95% | 91%    | 21 s           |
| qwen3:8b | extract-v9  | 25    | 97% | 95%    | 24 s           |
| qwen3:8b | extract-v10 | 25    | 99% | 98%    | 27 s           |

<!-- eval:end -->

Every column, how it is scored and how to run it: [evals/README.md](evals/README.md).

## Stack

Next.js 16 (App Router) · TypeScript · Tailwind CSS · Vercel AI SDK 7 · zod · TanStack Query · Zustand · Postgres (Neon) + Drizzle · Vitest · Playwright · GitHub Actions · Vercel

## Getting started

### With Docker

Runs the app with its own Postgres, so Postings, Insights and Profile work out of the box:

```bash
docker compose up --build
```

Then open http://localhost:3000. For a free local model there are two ways:

- **Ollama on your machine** (fastest on macOS and Windows, as it uses your GPU): install [Ollama](https://ollama.com), run `ollama pull qwen3:8b` and keep it running; the container reaches it at `host.docker.internal` (on Linux, start Ollama with `OLLAMA_HOST=0.0.0.0`).
- **Ollama in Docker too**, one command on any system. It runs on the CPU unless you have an NVIDIA GPU on Linux or Windows: then uncomment the GPU block in `docker-compose.yml`. On macOS Docker has no GPU, so the first option is much faster there.

  ```bash
  docker compose --profile ollama up --build
  ```

  The first start downloads the model (about 5 GB) before the app comes up. Pick another with `OLLAMA_MODEL=…`.

Either way, choose Ollama and `qwen3:8b` in Settings. Your posting and CV stay on your machine.

### On Vercel

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fzeynepdundar%2Ffortunately&project-name=fortunately&repository-name=fortunately)

Add a `DATABASE_URL` (Neon or any Postgres) in the project settings and run `pnpm db:migrate` against it once to keep postings; without it, analysis works and nothing is saved.

### From source

Requires Node 22+ and pnpm.

```bash
pnpm install
cp .env.example .env.local   # optional: DATABASE_URL (Neon or any Postgres)
pnpm db:migrate   # only with DATABASE_URL
pnpm dev
```

Without `DATABASE_URL` the analysis still works, but nothing is saved: Postings, Insights and Profile need the database.

Tests, migrations, evals and the other scripts: [CONTRIBUTING.md](CONTRIBUTING.md).

## Run with a free local model (Ollama)

```bash
ollama pull qwen3:8b   # about 5 GB; needs ~8 GB free RAM
pnpm dev
```

Then open Settings, choose **Ollama (local)** and keep the model as `qwen3:8b`.

## Privacy

The repo contains only fictional CVs and synthetic postings. Put anything real in `/private/` (git-ignored).

## License

[MIT](./LICENSE)
