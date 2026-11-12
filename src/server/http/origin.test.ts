import { describe, expect, it } from "vitest";
import { checkOrigin } from "./origin";

const APP = "https://elseglow.example";

describe("checkOrigin", () => {
  it.each(["GET", "HEAD", "OPTIONS", "get"])("allows safe method %s without Origin", (method) => {
    expect(checkOrigin(method, null, APP).ok).toBe(true);
  });

  it("allows unsafe methods from the app origin", () => {
    expect(checkOrigin("POST", APP, APP).ok).toBe(true);
  });

  it.each([
    ["missing", null],
    ["other site", "https://evil.example"],
    ["scheme downgrade", "http://elseglow.example"],
    ["subdomain", "https://x.elseglow.example"],
    ["opaque", "null"],
  ])("rejects unsafe methods with %s Origin", (_label, origin) => {
    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
      expect(checkOrigin(method, origin, APP)).toEqual({ ok: false, error: { code: "origin_rejected" } });
    }
  });
});
