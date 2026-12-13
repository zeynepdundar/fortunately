import { Output, streamText, type LanguageModel } from "ai";
import { sectionHint } from "@/lib/posting-sections";
import { fromModelExtraction } from "@/lib/extraction";
import { ModelExtraction, type Extraction } from "@/lib/schemas";

/** Bump when the instructions or sampling settings change, so eval results stay comparable. */
export const EXTRACTION_PROMPT_VERSION = "extract-v10";

export const EXTRACTION_INSTRUCTIONS = `You extract facts about the job and the candidate requirements from a job posting.
Return the facts, then the must-have requirements in mustHave and the nice-to-have requirements in niceToHave, each in the order of the posting. Never add anything the posting does not state.

FACTS
- title: the job title as written; company: the company name as written. null when absent.
- country: ISO 3166-1 alpha-2 code of the job location ("Berlin" -> "DE", "Amsterdam" -> "NL"). null when no single country is stated (e.g. "remote within the EU").
- city: the city as written, or null.
- workMode: "remote", "hybrid" or "onsite" as the posting states it; null when not stated.
- relocation: "yes" only when the posting explicitly offers relocation support, a relocation package or help with moving or visas; "no" only when it explicitly rules relocation out or requires candidates to live there already; otherwise "not_stated". Never guess.

WHAT TO INCLUDE
- Qualifications the candidate should have: technologies, years of experience, education, spoken languages, domain knowledge, ways of working.
- Skip the company description, benefits, salary and the team's duties. Exception: a technology named only in the duties goes in niceToHave.
- Read the posting to the end. Every line under Nice to have, Bonus, Preferred or Should have is a requirement too and goes in niceToHave. When the posting has such a section, niceToHave must not be empty.
- Never skip the requirements either: when the posting has a Requirements, Must have or What you bring section, mustHave must not be empty.

ONE ENTRY PER LINE
- Each bullet or sentence that states a requirement becomes exactly one entry. Never split it and never merge two lines.

MUST OR NICE
- mustHave: listed under Requirements, Must have, You have, What you bring, or phrased as required.
- niceToHave: listed under Nice to have, Bonus, Should have, Preferred, or marked as "a plus".

TEXT
- Copy the posting's own words. Keep technology names and anything in parentheses.
- You may drop filler like "Strong" or "Solid" at the start. Never paraphrase or summarise.

SKILLS
- List EVERY specific technology the entry names: languages, frameworks, libraries, tools, platforms, standards.
- Write each as a lowercase kebab-case slug ("react", "typescript", "next-js", "node-js", "github-actions"), in the order they appear.
- Use an empty list when the entry names no technology.

ANY OF
- true when the skills are alternatives and one of them is enough: joined by "or", "and/or", "such as", "e.g." or "or similar".
- false when all are required (joined by "and" or a comma without "or"), or when there are fewer than two skills.

CATEGORY
- technology: the entry names at least one technology, also when years are attached ("4+ years of React Native").
- experience: general experience that names no technology ("5+ years of frontend development", "experience building a design system").
- domain: subject or industry knowledge (payments, accessibility, web performance).
- education: degrees and certificates.
- soft_skill: ownership, communication, collaboration.
- other: spoken languages, location, travel, availability.

MIN YEARS
- The number of years if stated ("5+ years" -> 5), otherwise null. Never 0.

EXAMPLES
Posting lines:
  # Frontend Developer - Brightleaf (Rotterdam, hybrid)
  Requirements
  - 4+ years of Vue and Nuxt.
  - A state library such as Pinia or Vuex.
  - Unit testing with Jest, Vitest or Mocha.
  - Experience leading a framework migration.
  Nice to have
  - Fluent Dutch.
  We help with your move to the Netherlands.
Facts:
  {"title":"Frontend Developer","company":"Brightleaf","country":"NL","city":"Rotterdam","workMode":"hybrid","relocation":"yes"}
mustHave:
  {"text":"4+ years of Vue and Nuxt","category":"technology","skills":["vue","nuxt"],"anyOf":false,"minYears":4}
  {"text":"A state library such as Pinia or Vuex","category":"technology","skills":["pinia","vuex"],"anyOf":true,"minYears":null}
  {"text":"Unit testing with Jest, Vitest or Mocha","category":"technology","skills":["jest","vitest","mocha"],"anyOf":true,"minYears":null}
  {"text":"Experience leading a framework migration","category":"experience","skills":[],"anyOf":false,"minYears":null}
niceToHave:
  {"text":"Fluent Dutch","category":"other","skills":[],"anyOf":false,"minYears":null}`;

export type ExtractionResult = {
  output: Extraction;
  inputTokens?: number;
  outputTokens?: number;
};

/** qwen3's soft switch that skips its hidden reasoning step. */
export const NO_THINK = "/no_think";

/** The user message: the posting, plus a code-computed hint about nice-to-have sections. */
export function extractionPrompt(posting: string, prefix = ""): string {
  const hint = sectionHint(posting);
  return `${prefix}Job posting:\n<posting>\n${posting}\n</posting>${hint ? `\n\n${hint}` : ""}`;
}

export function streamExtraction({
  model,
  posting,
  disableThinking = false,
  abortSignal,
  onComplete,
  onFailure,
}: {
  model: LanguageModel;
  posting: string;
  /** Turn off the model's hidden reasoning step (only for models that support it). */
  disableThinking?: boolean;
  abortSignal?: AbortSignal;
  /** Called once with the validated output and token usage when the stream ends. */
  onComplete?: (result: ExtractionResult) => Promise<void> | void;
  /** Called once when the stream errors, is aborted or ends without valid output. */
  onFailure?: () => Promise<void> | void;
}) {
  const prefix = disableThinking ? `${NO_THINK}\n` : "";
  return streamText({
    model,
    instructions: EXTRACTION_INSTRUCTIONS,
    prompt: extractionPrompt(posting, prefix),
    output: Output.object({ schema: ModelExtraction }),
    // Extraction should be repeatable: the same posting gives the same list.
    temperature: 0,
    // Ollama ignores /no_think on its OpenAI-compatible API but honours reasoning_effort "none".
    providerOptions: disableThinking
      ? { ollama: { reasoningEffort: "none" } }
      : undefined,
    abortSignal,
    // Log only the message: provider errors can carry request details.
    onError: async ({ error }) => {
      console.error(
        "[extract] stream error:",
        error instanceof Error ? error.message : String(error),
      );
      await onFailure?.();
    },
    onAbort: async () => {
      await onFailure?.();
    },
    onEnd: async (event) => {
      if (!event.output) {
        await onFailure?.();
        return;
      }
      await onComplete?.({
        output: fromModelExtraction(event.output),
        inputTokens: event.totalUsage.inputTokens,
        outputTokens: event.totalUsage.outputTokens,
      });
    },
  });
}
