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
- **Search your postings** — ask "which jobs offer relocation?" and get the passages that say so, found by meaning as well as by word: embeddings in Postgres with pgvector, fused with keyword search ([below](#search-your-postings)). In the web app and over MCP.
- **Excel export** — your postings and the requirements they share, grouped Missing / Partial / Met, must-haves first.
- **MCP server** — check postings, list them and record decisions from Claude Desktop, Claude Code or Cursor; everything lands on the same Job postings page ([below](#use-from-claude-claude-code-or-cursor-mcp)).
- **Evals** — 25 labelled synthetic postings scored for extraction precision, recall and F1, and 35 labelled queries scored for search recall (below).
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

## Search your postings

The search box on the Job postings page, and the `search_postings` MCP tool, find saved postings by what they mean: "help with moving abroad" finds "we offer a relocation package to Berlin", with no word in common. This is retrieval-augmented generation without the generation step: the app returns the passages, and you (or your assistant) read them.

<p align="center"><img src="docs/search-demo.gif" width="800" alt="Screen recording: on the Job postings page, the search &quot;help with moving abroad&quot; returns five sample postings. First is one that sponsors visas and offers a relocation package to Berlin; second is one whose passage says it cannot offer relocation support or visa sponsorship."></p>

- **Indexing.** When an analysis finishes, the posting is split into chunks: each requirement, and the rest in sections of about 600 characters. Each chunk is embedded under its job title and stored in Postgres with [pgvector](https://github.com/pgvector/pgvector) (768 dimensions, HNSW index), next to a full-text index.
- **Embeddings.** Ollama `nomic-embed-text` or OpenAI `text-embedding-3-small`, through the Vercel AI SDK. Anthropic has no embedding API: with Anthropic, search is keyword only, and the page and the tool say so.
- **Hybrid search.** Keyword search and vector search each rank the chunks; the two rankings are fused by reciprocal rank and grouped by posting. Every query stays inside your workspace.
- **No verdict.** A passage that matches the topic can still say no ("we cannot offer relocation"), so the page shows the passage itself.

Measured on 35 labelled queries over the 25 synthetic postings, with `nomic-embed-text`:

| Search              | Recall@5 | MRR  |
| ------------------- | -------- | ---- |
| Keyword only        | 76%      | 0.78 |
| Vector only         | 74%      | 0.78 |
| Hybrid (what ships) | 83%      | 0.85 |

Each change since the first version, and the one thing not fixed (queries nothing fits still return their nearest postings): [evals/retrieval/README.md](evals/retrieval/README.md).

Postings analysed before search existed need embedding once:

```bash
ollama pull nomic-embed-text   # about 270 MB; or use --provider openai
pnpm embed:backfill
```

## Stack

Next.js 16 (App Router) · TypeScript · Tailwind CSS · Vercel AI SDK 7 · zod · TanStack Query · Zustand · Postgres (Neon) + pgvector + Drizzle · Model Context Protocol · Vitest · Playwright · GitHub Actions · Vercel

## Getting started

### With Docker

Runs the app with its own Postgres, so Job postings, Insights and Profile work out of the box:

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

Add a `DATABASE_URL` (Neon, or any Postgres with the pgvector extension) in the project settings and run `pnpm db:migrate` against it once to keep postings; without it, analysis works and nothing is saved.

### From source

Requires Node 22+ and pnpm.

```bash
pnpm install
cp .env.example .env.local   # optional: DATABASE_URL (Neon, or Postgres with pgvector)
pnpm db:migrate   # only with DATABASE_URL
pnpm dev
```

Without `DATABASE_URL` the analysis still works, but nothing is saved: Job postings, Insights and Profile need the database.

Tests, migrations, evals and the other scripts: [CONTRIBUTING.md](CONTRIBUTING.md).

## Run with a free local model (Ollama)

```bash
ollama pull qwen3:8b         # about 5 GB; needs ~8 GB free RAM
ollama pull nomic-embed-text # about 270 MB; for search by meaning
pnpm dev
```

Then open Settings, choose **Ollama (local)** and keep the model as `qwen3:8b`. Without `nomic-embed-text`, analysis works and search falls back to keywords.

## Use from Claude, Claude Code or Cursor (MCP)

Fortunately ships an [MCP](https://modelcontextprotocol.io) server, so an AI assistant can do what the web app does: analyse a posting, match it to your CV with the lines that prove it, and keep your Job postings list up to date. It runs on your computer over stdio and uses the same database, CV and preferences as the web app.

|                               | What it does                                                                                                                    |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `check_fit`                   | Analyse a posting and match it to your CV in one step: must-haves met, the missing ones, and the CV lines behind every verdict. |
| `extract_requirements`        | Read a posting into facts and must-have / nice-to-have requirements, and save it.                                               |
| `match_cv`                    | Match a saved posting to your CV. A cited line that does not exist turns the verdict into Missing.                              |
| `list_postings`               | Your postings in the Job postings page's order, filtered by section or country.                                                 |
| `search_postings`             | Find saved postings by meaning and by word, with the passages that match. Filter by status or country.                          |
| `get_insights`                | The must-haves you miss most, where the jobs are, relocation and statuses.                                                      |
| `set_status`                  | Mark a posting applied, interview, offer, rejected or skipped.                                                                  |
| `fortunately://cv`            | Resource: your CV as numbered lines.                                                                                            |
| `fortunately://analyses/{id}` | Resource: one analysis with every verdict and its evidence.                                                                     |
| `fit-check`                   | Prompt: check a posting, quote the evidence, then ask you whether to apply.                                                     |

### Set up

It needs the [from-source](#from-source) setup with a `DATABASE_URL`. With Docker Compose the database is not reachable from your machine, so the server cannot use it.

1. Run the app (`pnpm dev`) and analyse a posting or save your profile once: that creates your workspace.
2. Open **Settings → Use from Claude or Cursor**. It shows your workspace id and the exact config for this folder.
3. Paste it:
   - **Claude Desktop:** Settings → Developer → Edit Config, add it to `claude_desktop_config.json`, restart Claude.
   - **Cursor:** add it to `~/.cursor/mcp.json`.
   - **Claude Code:** run the `claude mcp add …` command from the card.

The config looks like this:

```json
{
  "mcpServers": {
    "fortunately": {
      "command": "pnpm",
      "args": ["--silent", "--dir", "/path/to/fortunately", "mcp"],
      "env": { "FORTUNATELY_WORKSPACE_ID": "your-workspace-id" }
    }
  }
}
```

The server reads `DATABASE_URL` from `.env.local` in that folder. `--silent` matters: stdout carries the protocol, so pnpm must not print its banner there.

### Settings

| Variable                               | Default                                             |                                                                                                                                        |
| -------------------------------------- | --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `FORTUNATELY_WORKSPACE_ID`             | —                                                   | Required with a database. From Settings.                                                                                               |
| `FORTUNATELY_PROVIDER`                 | `ollama`                                            | `ollama`, `anthropic` or `openai`. Also picks the embedding model for `search_postings`; with `anthropic` it searches by keyword only. |
| `FORTUNATELY_MODEL`                    | `qwen3:8b` (Ollama), `claude-haiku-5-5` (Anthropic) | Required for OpenAI.                                                                                                                   |
| `FORTUNATELY_THINKING`                 | `off`                                               | `on` lets thinking models reason first: slower.                                                                                        |
| `ANTHROPIC_API_KEY` / `OPENAI_API_KEY` | —                                                   | For those providers.                                                                                                                   |

Add them to `env` in the config. The server checks them at start and says what is missing. It also reads `.env.local`, so an `ANTHROPIC_API_KEY` or `OPENAI_API_KEY` you keep there for evals is used too when you pick that provider.

### Troubleshooting

- **Claude Desktop can't find `pnpm`.** Apps started from the Dock don't get your shell's `PATH`. Put the full path in `command`: run `which pnpm` and use what it prints.
- **A check times out.** A local model can take about a minute for `check_fit`. The server reports progress, which keeps most clients waiting; otherwise run `extract_requirements` and `match_cv` separately, or use a hosted model.
- **The server logs.** Claude Desktop shows them under Settings → Developer, or in `~/Library/Logs/Claude/mcp-server-fortunately.log` on macOS. Everything the server prints goes to stderr.
- **Try it without an assistant:**

  ```bash
  npx @modelcontextprotocol/inspector -e FORTUNATELY_WORKSPACE_ID=your-workspace-id pnpm --silent mcp
  ```

## Privacy

The repo contains only fictional CVs and synthetic postings. Put anything real in `/private/` (git-ignored).

## License

[MIT](./LICENSE)
