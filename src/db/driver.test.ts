import { describe, expect, it } from "vitest";
import { usesNeonHttp } from "./driver";

describe("usesNeonHttp", () => {
  it("uses the HTTP driver for Neon only", () => {
    expect(
      usesNeonHttp(
        "postgresql://u:p@ep-cool-1234.eu-central-1.aws.neon.tech/db?sslmode=require",
      ),
    ).toBe(true);
    expect(
      usesNeonHttp("postgres://fortunately:fortunately@db:5432/fortunately"),
    ).toBe(false);
    expect(usesNeonHttp("postgres://localhost/fortunately")).toBe(false);
  });
});
