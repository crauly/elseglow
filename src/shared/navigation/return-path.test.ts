import { describe, expect, it } from "vitest";
import { postIdFromReadPath, readPostPath, safeReturnPath } from "./return-path";

const ID = "6e15a1a0-5b9c-4fc2-8ad4-100000000033";

describe("return path after sign-in", () => {
  it("accepts only the read path of a post id", () => {
    expect(safeReturnPath(readPostPath(ID))).toBe(`/?read=${ID}`);
    expect(postIdFromReadPath(`/?read=${ID}`)).toBe(ID);
  });

  it.each([
    undefined,
    null,
    "",
    "/",
    "/me",
    "https://example.com/?read=" + ID,
    "//example.com/?read=" + ID,
    "/?read=not-a-uuid",
    `/?read=${ID}&x=1`,
    `/?read=${ID}/../admin`,
    `/account?read=${ID}`,
    ["/?read=" + ID],
  ])("rejects %j", (value) => {
    expect(safeReturnPath(value)).toBeNull();
  });
});
