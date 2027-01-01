/**
 * Split a posting into searchable chunks. Requirements are already one idea each, so
 * each is a chunk; the posting text adds what extraction leaves out (the role, the
 * team, benefits, relocation) as paragraphs of a few hundred characters.
 */

export type ChunkDraft = {
  kind: "requirement" | "section";
  position: number;
  text: string;
  requirementId: string | null;
};

/** Long enough to carry a whole thought, short enough that one topic dominates the vector. */
export const SECTION_TARGET_CHARS = 600;
/** Lines this short alone ("Benefits:", "Apply now") are only kept merged into a section. */
const MIN_CHUNK_CHARS = 20;

export function chunkPosting(input: {
  requirements: { id: string; text: string }[];
  postingText: string;
}): ChunkDraft[] {
  const requirementChunks: ChunkDraft[] = input.requirements
    .map((r) => ({ id: r.id, text: clean(r.text) }))
    .filter((r) => r.text.length > 0)
    .map((r, position) => ({
      kind: "requirement",
      position,
      text: r.text,
      requirementId: r.id,
    }));
  const sections = splitSections(input.postingText).map(
    (text, i): ChunkDraft => ({
      kind: "section",
      position: requirementChunks.length + i,
      text,
      requirementId: null,
    }),
  );
  return [...requirementChunks, ...sections];
}

/**
 * Paragraphs first (blank lines), then lines merged up to the target size, so a heading
 * stays with the list under it. A line longer than the target is cut at sentence ends.
 */
export function splitSections(
  text: string,
  target = SECTION_TARGET_CHARS,
): string[] {
  const out: string[] = [];
  for (const paragraph of text.split(/\n\s*\n/)) {
    let current = "";
    const lines = paragraph
      .split("\n")
      .map(clean)
      .filter(Boolean)
      .flatMap((line) =>
        line.length > target ? sentences(line, target) : line,
      );
    for (const line of lines) {
      if (current && current.length + 1 + line.length > target) {
        out.push(current);
        current = line;
      } else {
        current = current ? `${current}\n${line}` : line;
      }
    }
    if (current) out.push(current);
  }
  return mergeShort(out, target).filter((s) => s.length >= MIN_CHUNK_CHARS);
}

/** Join a short paragraph (a heading on its own) onto the next one when they fit. */
function mergeShort(parts: string[], target: number): string[] {
  const out: string[] = [];
  let pending = "";
  for (const part of parts) {
    const joined = pending ? `${pending}\n${part}` : part;
    if (pending && joined.length > target) {
      out.push(pending);
      pending = part;
    } else {
      pending = joined;
    }
    if (pending.length >= target / 3) {
      out.push(pending);
      pending = "";
    }
  }
  if (pending) out.push(pending);
  return out;
}

/** Cut a long line at sentence ends; a sentence longer than the target is cut at a space. */
function sentences(line: string, target: number): string[] {
  const out: string[] = [];
  let current = "";
  for (const sentence of line.split(/(?<=[.!?])\s+/)) {
    for (const piece of hardSplit(sentence, target)) {
      if (current && current.length + 1 + piece.length > target) {
        out.push(current);
        current = piece;
      } else {
        current = current ? `${current} ${piece}` : piece;
      }
    }
  }
  if (current) out.push(current);
  return out;
}

function hardSplit(text: string, target: number): string[] {
  const out: string[] = [];
  let rest = text;
  while (rest.length > target) {
    const cut = rest.lastIndexOf(" ", target);
    const at = cut > target / 2 ? cut : target;
    out.push(rest.slice(0, at).trim());
    rest = rest.slice(at).trim();
  }
  if (rest) out.push(rest);
  return out;
}

/** Bullets and runs of spaces carry no meaning for search. */
function clean(text: string): string {
  return text
    .replace(/^\s*(?:[-*•·▪◦]|\d+[.)])\s+/, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Bumped whenever embeddingInput changes: stored vectors from another format are not
 * comparable, so the backfill re-embeds them.
 */
export const CHUNK_FORMAT = "ctx1";

/** What is stored in embedding_model: the model and the input format it embedded. */
export function embeddingKey(embedderId: string): string {
  return `${embedderId}@${CHUNK_FORMAT}`;
}

/**
 * The text that is embedded: the chunk under its posting's job title. A requirement
 * alone ("Kafka", "Go.") carries little meaning for a vector; under "Backend Engineer
 * (Go)" it carries more. The company name is left out: in the retrieval eval it made
 * results worse, a made-up name adds noise. Only the vector sees this: keyword search
 * and the results use the chunk text alone.
 */
export function embeddingInput(
  chunk: { kind: ChunkDraft["kind"]; text: string },
  posting: { title: string | null },
): string {
  const body =
    chunk.kind === "requirement" ? `Requirement: ${chunk.text}` : chunk.text;
  return posting.title ? `${posting.title}\n${body}` : body;
}
