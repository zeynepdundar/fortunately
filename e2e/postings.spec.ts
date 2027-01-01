import { expect, test } from "@playwright/test";

// CI runs without DATABASE_URL, so the list explains that it needs a database.
test("postings page explains the database requirement without DATABASE_URL", async ({
  page,
}) => {
  await page.goto("/postings");
  await expect(
    page.getByRole("heading", { name: "Job postings", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("status")).toContainText("DATABASE_URL");
});

test("header links to the postings page", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Job postings", exact: true }).click();
  await expect(page).toHaveURL(/\/postings$/);
});

test("Excel export explains the database requirement without DATABASE_URL", async ({
  request,
}) => {
  const res = await request.get("/api/export");
  expect(res.status()).toBe(400);
  expect(await res.json()).toEqual({ error: "db_required" });
});

test("search explains the database requirement without DATABASE_URL", async ({
  request,
}) => {
  const res = await request.post("/api/search", {
    data: { query: "relocation", provider: "anthropic" },
  });
  expect(res.status()).toBe(400);
  expect((await res.json()).error).toBe("db_required");
});
