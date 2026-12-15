import { describe, expect, it } from "vitest";
import { analysisReturnPath, matchOnArrival } from "./return-path";

const ID = "31728988-a4a7-47cd-9d22-9d83431382e7";

describe("analysisReturnPath", () => {
  it("accepts an analysis page", () => {
    expect(analysisReturnPath(`/analyses/${ID}`)).toBe(`/analyses/${ID}`);
  });

  it.each([
    undefined,
    null,
    ["/analyses/" + ID],
    "",
    "/analyses/not-a-uuid",
    `/analyses/${ID}?match=1`,
    `/analyses/${ID}/../../settings`,
    `//evil.example/analyses/${ID}`,
    `https://evil.example/analyses/${ID}`,
    "/postings",
  ])("rejects %j", (value) => {
    expect(analysisReturnPath(value)).toBeNull();
  });
});

describe("matchOnArrival", () => {
  it("asks the analysis page to start matching", () => {
    expect(matchOnArrival(`/analyses/${ID}`)).toBe(`/analyses/${ID}?match=1`);
  });
});
