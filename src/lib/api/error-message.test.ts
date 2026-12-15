import { describe, expect, it } from "vitest";
import { errorMessage, isProviderDisabled } from "./error-message";

const serverError = (body: object) => new Error(JSON.stringify(body));

describe("errorMessage", () => {
  it("shows the server's message", () => {
    expect(
      errorMessage(
        serverError({ error: "missing_key", message: "Add your key." }),
      ),
    ).toBe("Add your key.");
  });

  it("falls back for provider and network errors", () => {
    expect(errorMessage(new Error("fetch failed"))).toMatch(
      /^Something went wrong/,
    );
  });
});

describe("isProviderDisabled", () => {
  it("is true for the provider_disabled error", () => {
    expect(
      isProviderDisabled(
        serverError({ error: "provider_disabled", message: "…" }),
      ),
    ).toBe(true);
  });

  it("is false for other errors", () => {
    expect(isProviderDisabled(serverError({ error: "missing_key" }))).toBe(
      false,
    );
    expect(isProviderDisabled(new Error("fetch failed"))).toBe(false);
  });
});
