import { describe, expect, it } from "vitest";
import { REPO_URL, reportIssueUrl } from "./report-issue";

function parse(url: string) {
  const parsed = new URL(url);
  return {
    base: `${parsed.origin}${parsed.pathname}`,
    title: parsed.searchParams.get("title"),
    body: parsed.searchParams.get("body") ?? "",
  };
}

describe("reportIssueUrl", () => {
  it("opens a new issue on the repo with model and prompt versions", () => {
    const { base, title, body } = parse(
      reportIssueUrl({
        provider: "ollama",
        model: "qwen3:8b",
        promptVersion: "extract-v9",
        matchPromptVersion: "match-v2",
      }),
    );
    expect(base).toBe(`${REPO_URL}/issues/new`);
    expect(title).toBe("Wrong result: extract-v9");
    expect(body).toContain("- Model: ollama / qwen3:8b");
    expect(body).toContain("- Extraction prompt: extract-v9");
    expect(body).toContain("- Match prompt: match-v2");
  });

  it("leaves the match prompt out before a CV match", () => {
    const { body } = parse(
      reportIssueUrl({
        provider: "anthropic",
        model: "claude-haiku-5-5",
        promptVersion: "extract-v9",
        matchPromptVersion: null,
      }),
    );
    expect(body).not.toContain("Match prompt");
  });

  it("encodes characters that would break the query string", () => {
    const url = reportIssueUrl({
      provider: "openai",
      model: "a&b=c #1",
      promptVersion: "extract-v9",
      matchPromptVersion: null,
    });
    expect(parse(url).body).toContain("- Model: openai / a&b=c #1");
  });
});
