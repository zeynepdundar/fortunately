export const REPO_URL = "https://github.com/zeynepdundar/fortunately";

export type ReportContext = {
  provider: string;
  model: string;
  /** The extraction prompt version stored with the analysis. */
  promptVersion: string;
  /** The app's current match prompt, when the analysis has CV matches. */
  matchPromptVersion: string | null;
};

/**
 * A prefilled "new issue" link for a wrong or missing requirement or verdict.
 * It carries the model and prompt versions only: the posting and the CV are never
 * added, so nothing the user pasted leaves the app unless they choose to paste it.
 */
export function reportIssueUrl(context: ReportContext): string {
  const lines = [
    `- Model: ${context.provider} / ${context.model}`,
    `- Extraction prompt: ${context.promptVersion}`,
  ];
  if (context.matchPromptVersion) {
    lines.push(`- Match prompt: ${context.matchPromptVersion}`);
  }
  const body = [
    ...lines,
    "",
    "## What was wrong",
    "",
    "<!-- A missing or invented requirement, must/nice swapped, a wrong verdict or cited CV line … -->",
    "",
    "## Expected",
    "",
    "",
    "## Posting excerpt (optional)",
    "",
    "<!-- Only the lines that matter. Remove names and anything personal: this issue is public. -->",
    "",
  ].join("\n");
  const params = new URLSearchParams({
    title: `Wrong result: ${context.promptVersion}`,
    body,
  });
  return `${REPO_URL}/issues/new?${params.toString()}`;
}
