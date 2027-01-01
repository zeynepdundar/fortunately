# Contributing

Thanks for taking a look. Issues and pull requests are welcome; small ones are easiest to review.

## Ground rules

- **Fictional data only.** No real CVs, no real postings, no real company names in the repo. Keep
  anything real in `/private/`, which is git-ignored.
- **No secrets.** Keys live in `.env.local`; only `.env.example` is committed.
- **The model extracts, code decides.** Ranking, thresholds and filters are plain TypeScript in
  `src/lib/criteria/`, with unit tests. Keep decisions out of prompts.
- **Prompt changes are measured.** Bump the prompt version in `src/lib/ai/`, run
  `pnpm eval --model ollama:qwen3:8b` and commit the new result with the change.

## Setup

See [Getting started](README.md#getting-started) in the README. Everything below runs from the
repo root.

## Scripts

| Script                                               | What it does                                                                    |
| ---------------------------------------------------- | ------------------------------------------------------------------------------- |
| `pnpm dev`                                           | Dev server on http://localhost:3000                                             |
| `pnpm lint` / `pnpm typecheck` / `pnpm format:check` | Static checks                                                                   |
| `pnpm test`                                          | Unit tests (Vitest), including the eval-case and scoring tests                  |
| `pnpm e2e`                                           | End-to-end tests (Playwright); CI runs them on every push                       |
| `pnpm db:generate` / `pnpm db:migrate`               | Create / apply Drizzle migrations                                               |
| `pnpm eval --model ollama:qwen3:8b`                  | Run the extraction eval (free with Ollama; Anthropic or OpenAI use your key)    |
| `pnpm eval:retrieval`                                | Run the posting-search eval (Ollama `nomic-embed-text`, or `--provider openai`) |
| `pnpm embed:backfill`                                | Embed saved postings that have no embeddings yet                                |
| `pnpm eval --rescore`                                | Re-score saved eval runs after a scoring change                                 |
| `pnpm samples:build --model ollama:qwen3:8b`         | Precompute the "Try a sample" results                                           |

## Before you open a pull request

Run what CI runs:

```bash
pnpm lint && pnpm typecheck && pnpm format:check && pnpm test && pnpm build
```

Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/)
(`feat(postings): …`, `fix(extract): …`, `docs(readme): …`).
