# Retrieval eval

How well posting search finds the right postings, with labelled questions over the 25
**synthetic** postings of the extraction eval.

```bash
pnpm eval:retrieval                     # Ollama with nomic-embed-text (ollama pull nomic-embed-text)
pnpm eval:retrieval --provider openai   # text-embedding-3-small, needs OPENAI_API_KEY in .env.local
```

The run loads the postings into an in-memory Postgres with pgvector (PGlite), chunks and embeds
them as the app does, and runs every query three ways: keyword only, vector only and hybrid (both,
fused by rank). No language model runs: the requirements come from the gold labels.

## Results

<!-- eval:start -->

| Search    | Embedder                | Mode    | Recall@5 | MRR  | Exact terms | Other words | Questions | No-match queries left empty | Date       |
| --------- | ----------------------- | ------- | -------- | ---- | ----------- | ----------- | --------- | --------------------------- | ---------- |
| search-v1 | ollama:nomic-embed-text | keyword | 73%      | 0.75 | 100%        | 53%         | 76%       | 33%                         | 2027-01-01 |
| search-v1 | ollama:nomic-embed-text | vector  | 73%      | 0.78 | 100%        | 53%         | 75%       | 0%                          | 2027-01-01 |
| search-v1 | ollama:nomic-embed-text | hybrid  | 81%      | 0.80 | 100%        | 67%         | 83%       | 0%                          | 2027-01-01 |
| search-v2 | ollama:nomic-embed-text | keyword | 73%      | 0.75 | 100%        | 53%         | 76%       | 33%                         | 2027-01-01 |
| search-v2 | ollama:nomic-embed-text | vector  | 74%      | 0.78 | 100%        | 53%         | 78%       | 0%                          | 2027-01-01 |
| search-v2 | ollama:nomic-embed-text | hybrid  | 82%      | 0.85 | 100%        | 65%         | 87%       | 0%                          | 2027-01-01 |
| search-v3 | ollama:nomic-embed-text | keyword | 74%      | 0.76 | 100%        | 53%         | 80%       | 33%                         | 2027-01-01 |
| search-v3 | ollama:nomic-embed-text | vector  | 74%      | 0.78 | 100%        | 53%         | 78%       | 0%                          | 2027-01-01 |
| search-v3 | ollama:nomic-embed-text | hybrid  | 82%      | 0.85 | 100%        | 65%         | 87%       | 0%                          | 2027-01-01 |
| search-v4 | ollama:nomic-embed-text | keyword | 76%      | 0.78 | 100%        | 53%         | 88%       | 33%                         | 2027-01-01 |
| search-v4 | ollama:nomic-embed-text | vector  | 74%      | 0.78 | 100%        | 53%         | 78%       | 0%                          | 2027-01-01 |
| search-v4 | ollama:nomic-embed-text | hybrid  | 83%      | 0.85 | 100%        | 65%         | 91%       | 0%                          | 2027-01-01 |

<!-- eval:end -->

35 queries, so one query is about 3 points of Recall@5: read small differences as noise.

## What each version changed

- **search-v1:** keyword search (tsvector, the query's words OR-ed) and vector search (cosine
  distance) fused by reciprocal rank (k = 60). Equal keyword scores are broken by posting and
  position, so a run always gives the same numbers.
- **search-v2:** each chunk is embedded under its job title ("Backend Engineer (Go)\nRequirement:
  Kafka"), not alone. Hybrid MRR 0.80 → 0.85. Adding the company name as well made vector search
  worse (73% → 70%): made-up company names add noise.
- **search-v3:** a dot between letters becomes a space in chunks and queries, so "Vue" finds
  "Vue.js" and "Node" finds "Node.js". Postgres keeps "vue.js" as one token otherwise.
- **search-v4:** query words found in more than 10% of the workspace's chunks ("experience",
  "team") are dropped before keyword search, as stopwords would be. Questions 87% → 91%. The same
  at 20%; 5% drops words that matter.

### Not fixed: queries nothing fits

Vector search always returns its nearest chunks, so no-match queries ("Ruby on Rails") still get
five postings. A similarity floor does not help with nomic-embed-text: the top similarity of
no-match queries (0.55–0.61) sits inside the range of relevant results (10th to 90th percentile
0.59–0.71), so any floor that removes them also removes right answers ("pgvector" at 0.59). The
answer step has to say when nothing fits.

## How it is scored

- **Recall@5:** relevant postings in the top 5, out of the most that fit there (a query with nine
  relevant postings scores 100% when all five results are relevant).
- **MRR:** mean of 1 / rank of the first relevant posting (0 when none is returned).
- **Exact terms / Other words / Questions:** Recall@5 by query type: a term the postings contain
  ("Kafka"), the idea in other words ("event streaming between services"), and how a person would
  ask ("Which jobs offer relocation or visa support?").
- **No-match queries left empty:** queries nothing in the postings fits ("Ruby on Rails"); the
  right answer is no result, not the nearest posting.

## Queries

`queries.json`: `{ id, type, query, relevant }`, with `relevant` the case numbers of every posting
that answers the query, labelled by hand against `evals/cases`. `score.test.ts` checks that every
label points at a posting that exists.
