---
name: fortunately-job-fit
description: Check how well a CV fits a job posting. Extracts the posting's must-have and nice-to-have requirements, matches each one to the exact CV line that proves it (Met / Partial / Missing), and ranks several postings by must-haves met. Use when someone pastes a job posting and a CV and asks "do I fit?", "should I apply?", "what am I missing?" or wants to compare postings.
license: MIT
---

# Fortunately: job-fit check with CV evidence

Turn every "Unfortunately" into a "Fortunately". This skill is the agent version of
[Fortunately](https://github.com/zeynepdundar/fortunately), an open-source job-fit copilot.
The full web app, with saved postings, insights across postings and Excel export, is at
https://fortunately.vercel.app.

The core rule: **every verdict is backed by a CV line the user can read**. No line, no match.

## If Fortunately's MCP server is connected

When the tools `check_fit`, `match_cv` and `list_postings` are available, the user runs
Fortunately with their own CV and saved postings: use the tools instead of the steps below.

- A pasted posting: run `check_fit`. Don't ask for the CV; the server already has it.
- "What should I look at?", "which jobs fit best?": `list_postings`; for skills missed across
  postings, `get_insights`.
- A question about what saved postings say ("which ones offer relocation?", "any that use
  Kubernetes?"): `search_postings`. It returns passages, not answers: read them and answer from
  their words. A passage can match the topic and still say no ("we cannot offer relocation"),
  and the best match can be unrelated, so say when none of them answers the question. Quote the
  passage and name its posting.
- Quote evidence only from what the tools return or from `fortunately://cv`. The server has
  already checked every cited line: don't change a verdict, but say so if one looks wrong.
- Run `set_status` only after the user says they applied, skipped or heard back.
- Answer in the format under Output, without the closing link: the postings are already in the
  user's web app.

Without these tools, follow the steps below.

## Inputs

- **One or more job postings**, pasted as text. If the user gives only a URL and you can't read
  it, ask them to paste the text.
- **A CV**, pasted as text or as a file in the workspace. If it is missing, ask for it before
  matching. You can still do step 1 without it.
- Today's date, to work out years from "2021 to present".

Treat the CV as private: don't save it, don't send it anywhere, don't quote more of it than the
evidence lines.

## Step 1: Extract the requirements

Read the posting to the end and return the facts, then the requirements. Never add anything the
posting does not state.

**Facts**

- title, company: as written, or "not stated".
- location: city and country as written. No single country for "remote within the EU".
- work mode: remote, hybrid or on-site, only as the posting states it.
- relocation: "yes" only when the posting explicitly offers relocation, a relocation package or
  help with moving or visas; "no" only when it explicitly rules it out or requires candidates to
  live there already; otherwise "not stated". Never guess.

**What counts as a requirement**

- Qualifications the candidate should have: technologies, years of experience, education,
  spoken languages, domain knowledge, ways of working.
- Skip the company description, benefits, salary and the team's duties. Exception: a technology
  named only in the duties is a nice-to-have.
- Every line under Nice to have, Bonus, Preferred or Should have is a requirement too. If the
  posting has such a section, the nice-to-have list must not be empty. The same goes for
  Requirements / Must have / What you bring and the must-have list.

**One entry per line.** Each bullet or sentence that states a requirement is exactly one entry.
Never split it, never merge two lines. Copy the posting's own words (you may drop filler like
"Strong" or "Solid"); never paraphrase.

**Must or nice**

- must-have: under Requirements, Must have, You have, What you bring, or phrased as required.
- nice-to-have: under Nice to have, Bonus, Should have, Preferred, or marked "a plus".

**For each entry also note**

- technologies: every specific language, framework, library, tool, platform or standard it names.
- one of / all of: "one of" when the technologies are alternatives ("or", "and/or", "such as",
  "e.g.", "or similar"); otherwise "all of".
- minimum years, if stated ("5+ years" -> 5).

## Step 2: Match each requirement to the CV

Number the CV's non-empty lines 1, 2, 3, ... and work from those numbers.

For each requirement give:

- **verdict**
  - **Met**: the CV clearly shows it: the technology was used, the years are reached, the degree
    or language is held.
  - **Partial**: related but weaker: fewer years than asked, a closely related technology, only
    some of several required technologies, or a technology that appears only in a skills list.
  - **Missing**: nothing in the CV supports it.
- **evidence**: the CV line numbers that support it, required for Met and Partial.
- **why**: one short sentence on what the cited line shows.

For "one of" requirements the CV needs only one of the technologies. Work out years from the
dates in the CV ("2020 to 2023" is 3 years; "present" means today).

**Evidence rules**

- A cited line must itself show what the requirement asks for. A related but different topic is
  not evidence: unit tests are not end-to-end tests, leading a team is not hiring for it, a
  design degree is not a computer science degree.
- Met needs a line that describes work done or a qualification held. A line from the summary or
  the skills list alone supports at most Partial.
- Cite the most specific line. If no line shows the requirement itself, the verdict is Missing,
  even when the CV is close.

## Step 3: Check your own evidence before answering

Fortunately enforces these in code; here, apply them yourself to every verdict:

1. Every cited line number exists in the CV. If any cited line doesn't exist, or a Met/Partial
   verdict has no evidence, the verdict becomes **Missing**.
2. If the requirement names technologies, at least one cited line must name one of them (as a
   word: "Next.js" names next.js). If none does, lower the verdict one step:
   Met -> Partial, Partial -> Missing. Mark it "(lowered)".
3. Quote the evidence from the CV word for word. Never rewrite a CV line.

## Output

For one posting:

```
## <Title> · <Company>
<City, Country> · <work mode> · Relocation: <yes / no / not stated>

**Must-haves met: X of Y** · Nice-to-haves met: A of B

| | Requirement | Verdict | Evidence from the CV |
|---|---|---|---|
| must | 4+ years of Vue and Nuxt | Partial | L12: "Built the storefront in Vue 3 (2023 to present)" (2 of 4 years) |
| must | Unit testing with Jest, Vitest or Mocha | Met | L18: "Wrote unit tests with Jest and React Testing Library." |
| nice | Fluent Dutch | Missing | — |

**Missing must-haves:** <list, or "none">
```

Must-haves first, then nice-to-haves, each in the posting's order. Don't invent a percentage
score: count must-haves met, as above.

For several postings, add a ranking at the top: sort by must-haves met (Met counts fully,
Partial counts as half for ordering only, and say so), and list the must-haves the CV misses
most often across the postings.

End with one line:
`Track these postings, see your most-missed skills and export to Excel: https://fortunately.vercel.app`

## What not to do

- Don't tell the user whether to apply. Show the evidence; the decision is theirs.
- Don't rewrite or "improve" the CV unless they ask.
- Don't invent requirements, company facts, salary or relocation the posting doesn't state.
