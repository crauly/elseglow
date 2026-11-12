import { describe, expect, it } from "vitest";
import { generateSessionToken, hashSessionToken, isWellFormedSessionToken } from "./session-token";

describe("session tokens", () => {
  it("generates distinct 32-byte base64url tokens without padding", () => {
    const tokens = new Set(Array.from({ length: 100 }, generateSessionToken));
    expect(tokens.size).toBe(100);
    for (const token of tokens) {
      expect(isWellFormedSessionToken(token)).toBe(true);
      expect(Buffer.from(token, "base64url")).toHaveLength(32);
    }
  });

  it("hashes to 32 bytes deterministically", () => {
    const token = generateSessionToken();
    expect(hashSessionToken(token)).toHaveLength(32);
    expect(hashSessionToken(token).equals(hashSessionToken(token))).toBe(true);
    expect(hashSessionToken(token).equals(hashSessionToken(generateSessionToken()))).toBe(false);
  });
});
