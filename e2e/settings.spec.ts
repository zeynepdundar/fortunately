import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("saving a key in Settings enables Analyze", async ({ page }) => {
  await page.goto("/settings");
  await expect(page.getByLabel("Model", { exact: true })).toHaveValue(
    "claude-haiku-5-5",
  );

  await page
    .getByLabel("Anthropic API key", { exact: true })
    .fill("sk-ant-test");
  await expect(page.getByRole("status")).toContainText("Ready to analyze");

  await page.getByRole("link", { name: "Go to Analyze" }).click();
  await page.getByLabel("Sample postings").selectOption({ index: 1 });
  await expect(
    page.getByRole("button", { name: "Extract requirements" }),
  ).toBeEnabled();
});

test("Clear key removes the key", async ({ page }) => {
  await page.goto("/settings");
  await page
    .getByLabel("Anthropic API key", { exact: true })
    .fill("sk-ant-test");
  await page.getByRole("button", { name: "Clear key" }).click();
  await expect(
    page.getByLabel("Anthropic API key", { exact: true }),
  ).toHaveValue("");
  await expect(page.getByRole("status")).toContainText("Add a model and a key");
});

// CI runs a production build without OLLAMA_BASE_URL, like the hosted site;
// local runs use `pnpm dev`, where Ollama is enabled.
test("Ollama needs no key when it is enabled", async ({ page }) => {
  test.skip(!!process.env.CI, "Ollama is disabled in the CI build");
  await page.goto("/settings");
  await page.getByLabel("Ollama (local)", { exact: true }).check();
  await expect(page.getByRole("status")).toContainText("Ready to analyze");
});

test("hosted Ollama explains how to run Fortunately locally", async ({
  page,
}) => {
  test.skip(!process.env.CI, "Ollama is enabled in local development");
  await page.goto("/settings");
  await page.getByLabel("Ollama (local)", { exact: true }).check();
  await expect(
    page.getByText("this hosted version can't reach it"),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "run Fortunately on your machine" }),
  ).toHaveAttribute("href", /#getting-started$/);
  await expect(page.getByRole("status")).toContainText(
    "Ollama needs Fortunately running on your computer",
  );
  await expect(
    page.getByRole("link", { name: "Go to Analyze" }),
  ).toHaveAttribute("aria-disabled", "true");
});

test("Ollama model suggestions and thinking toggle", async ({ page }) => {
  await page.goto("/settings");
  await page.getByLabel("Ollama (local)", { exact: true }).check();
  await expect(page.getByLabel("Model", { exact: true })).toHaveValue(
    "qwen3:8b",
  );
  await expect(
    page.getByLabel("Thinking mode", { exact: true }),
  ).not.toBeChecked();

  await page.getByLabel("Model", { exact: true }).fill("llama3.1:8b");
  await expect(page.getByLabel("Thinking mode", { exact: true })).toHaveCount(
    0,
  );
});

test("MCP card gives the config for the visitor's workspace", async ({
  page,
  context,
  baseURL,
}) => {
  // Any well-formed id: the card reads it from the cookie and saves nothing.
  const workspaceId = "0b5e7c1a-7d2f-4a8e-9c3b-2f6d8e4a1b90";
  await context.addCookies([
    { name: "fortunately_ws", value: workspaceId, url: baseURL! },
  ]);
  await page.goto("/settings");
  const card = page.getByRole("region", { name: "Use from Claude or Cursor" });
  await expect(card).toBeVisible();
  test.skip(
    await card.getByText("it needs the database").isVisible(),
    "The MCP card needs DATABASE_URL.",
  );

  await expect(card.getByText(workspaceId, { exact: true })).toBeVisible();
  const config = JSON.parse((await card.locator("#mcp-json").textContent())!);
  expect(config.mcpServers.fortunately).toMatchObject({
    command: "pnpm",
    env: { FORTUNATELY_WORKSPACE_ID: workspaceId },
  });
  await expect(card.locator("#mcp-claude-code")).toContainText(
    "claude mcp add --transport stdio",
  );

  const results = await new AxeBuilder({ page })
    .include("section[aria-labelledby='mcp-heading']")
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(results.violations.map((v) => v.id)).toEqual([]);
});
