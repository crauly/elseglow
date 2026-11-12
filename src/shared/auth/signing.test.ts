import { secp256k1 } from "@noble/curves/secp256k1.js";
import { describe, expect, it } from "vitest";
import { fromBase64Url, toBase64Url } from "./encoding";
import { decodePublicKey, generateKeyPair, isValidPublicKey, publicKeyFingerprint } from "./keys";
import { buildAuthMessage, signAuthMessage, verifyAuthSignature, type AuthMessageFields } from "./signing";

const fields: AuthMessageFields = {
  origin: "https://elseglow.example",
  purpose: "login",
  challengeId: "0b6c1f4e-8f0a-4a33-9f55-2a4f4f1c9a10",
  nonce: toBase64Url(new Uint8Array(32).fill(7)),
  expiresAtMs: 1_800_000_000_000,
};

const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");

describe("base64url", () => {
  it("round-trips and is unpadded", () => {
    for (const length of [0, 1, 2, 3, 32, 33, 64]) {
      const bytes = Uint8Array.from({ length }, (_, i) => (i * 37 + 11) % 256);
      const text = toBase64Url(bytes);
      expect(text).not.toMatch(/[=+/]/);
      expect(fromBase64Url(text)).toEqual(bytes);
    }
  });

  it.each(["AA==", "A", "AA+/", "AA ", "ほ", "AB", "AAB"])("rejects %j", (text) => {
    expect(fromBase64Url(text)).toBeNull();
  });
});

describe("auth message", () => {
  it("has a fixed byte layout", () => {
    // Pinned vector: tag, origin, purpose, id, nonce and expiry, each with a 4-byte length.
    expect(hex(buildAuthMessage(fields))).toBe(
      "00000010" + hex(new TextEncoder().encode("kiroween-auth-v1")) +
        "00000018" + hex(new TextEncoder().encode("https://elseglow.example")) +
        "00000005" + hex(new TextEncoder().encode("login")) +
        "00000024" + hex(new TextEncoder().encode(fields.challengeId)) +
        "0000002b" + hex(new TextEncoder().encode(fields.nonce)) +
        "0000000d" + hex(new TextEncoder().encode("1800000000000")),
    );
  });

  it("cannot be confused by moving bytes between fields", () => {
    const a = buildAuthMessage({ ...fields, origin: "https://a.example", purpose: "login" });
    const b = buildAuthMessage({ ...fields, origin: "https://a.examplelogin", purpose: "login" });
    expect(a).not.toEqual(b);
  });

  it("rejects an invalid expiry", () => {
    expect(() => buildAuthMessage({ ...fields, expiresAtMs: -1 })).toThrow(RangeError);
    expect(() => buildAuthMessage({ ...fields, expiresAtMs: 1.5 })).toThrow(RangeError);
  });
});

describe("sign and verify", () => {
  const { secretKey, publicKey } = generateKeyPair();

  it("produces a 64-byte low-S signature that verifies", () => {
    const signature = signAuthMessage(secretKey, fields);
    expect(signature).toHaveLength(64);
    expect(secp256k1.Signature.fromBytes(signature, "compact").hasHighS()).toBe(false);
    expect(verifyAuthSignature(signature, fields, publicKey)).toBe(true);
  });

  it.each([
    ["origin", { origin: "https://evil.example" }],
    ["purpose", { purpose: "register" as const }],
    ["challenge id", { challengeId: "11111111-1111-4111-8111-111111111111" }],
    ["nonce", { nonce: toBase64Url(new Uint8Array(32).fill(8)) }],
    ["expiry", { expiresAtMs: fields.expiresAtMs + 1 }],
  ])("does not verify for a different %s", (_label, change) => {
    const signature = signAuthMessage(secretKey, fields);
    expect(verifyAuthSignature(signature, { ...fields, ...change }, publicKey)).toBe(false);
  });

  it("does not verify for another key", () => {
    const signature = signAuthMessage(secretKey, fields);
    expect(verifyAuthSignature(signature, fields, generateKeyPair().publicKey)).toBe(false);
  });

  it("rejects the malleated high-S form of a valid signature", () => {
    const signature = signAuthMessage(secretKey, fields);
    const parsed = secp256k1.Signature.fromBytes(signature, "compact");
    const n = secp256k1.Point.CURVE().n;
    const highS = new secp256k1.Signature(parsed.r, n - parsed.s).toBytes("compact");
    expect(highS).not.toEqual(signature);
    expect(verifyAuthSignature(highS, fields, publicKey)).toBe(false);
  });

  it.each([0, 63, 65, 71])("rejects a signature of %i bytes", (length) => {
    expect(verifyAuthSignature(new Uint8Array(length).fill(1), fields, publicKey)).toBe(false);
  });

  it("rejects an all-zero signature and a malformed key without throwing", () => {
    expect(verifyAuthSignature(new Uint8Array(64), fields, publicKey)).toBe(false);
    expect(verifyAuthSignature(signAuthMessage(secretKey, fields), fields, new Uint8Array(33))).toBe(false);
  });
});

describe("public keys", () => {
  it("accepts compressed keys only", () => {
    const { publicKey } = generateKeyPair();
    expect(isValidPublicKey(publicKey)).toBe(true);
    expect(isValidPublicKey(secp256k1.getPublicKey(generateKeyPair().secretKey, false))).toBe(false);
    expect(isValidPublicKey(publicKey.slice(0, 32))).toBe(false);
    expect(isValidPublicKey(new Uint8Array(33))).toBe(false);
  });

  it("decodes base64url and fingerprints with SHA-256", () => {
    const { publicKey } = generateKeyPair();
    expect(decodePublicKey(toBase64Url(publicKey))).toEqual(publicKey);
    expect(decodePublicKey("AAAA")).toBeNull();
    expect(publicKeyFingerprint(publicKey)).toHaveLength(32);
  });
});
