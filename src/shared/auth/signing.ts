import { secp256k1 } from "@noble/curves/secp256k1.js";
import { concatBytes, lengthPrefixed } from "./encoding";
import { isValidPublicKey } from "./keys";

/** Domain tag fixed by TD v0.3 §2. It predates the Elseglow name and stays as written. */
export const AUTH_DOMAIN_TAG = "kiroween-auth-v1";

export const AUTH_PURPOSES = ["register", "login"] as const;
export type AuthPurpose = (typeof AUTH_PURPOSES)[number];

/** 64-byte compact (r || s) signature (TD v0.3 §1). */
export const SIGNATURE_BYTES = 64;

export type AuthMessageFields = {
  /** Service origin as configured on the server (APP_ORIGIN), never taken from the client. */
  origin: string;
  purpose: AuthPurpose;
  challengeId: string;
  /** The nonce exactly as transmitted: base64url of 32 random bytes. */
  nonce: string;
  /** Expiry as milliseconds since the Unix epoch. */
  expiresAtMs: number;
};

const encoder = new TextEncoder();

/**
 * The signed message: the domain tag, origin, purpose, challenge id, nonce and expiry in this
 * fixed order, each as UTF-8 with a 4-byte big-endian length prefix, so no two different
 * field sets can produce the same bytes (TD v0.3 §2).
 */
export function buildAuthMessage(fields: AuthMessageFields): Uint8Array {
  if (!Number.isSafeInteger(fields.expiresAtMs) || fields.expiresAtMs < 0) {
    throw new RangeError("expiresAtMs must be a non-negative safe integer");
  }
  return concatBytes(
    [AUTH_DOMAIN_TAG, fields.origin, fields.purpose, fields.challengeId, fields.nonce, String(fields.expiresAtMs)].map(
      (field) => lengthPrefixed(encoder.encode(field)),
    ),
  );
}

/** ECDSA over SHA-256(message) with a low-S compact signature, using noble's defaults. */
export function signAuthMessage(secretKey: Uint8Array, fields: AuthMessageFields): Uint8Array {
  return secp256k1.sign(buildAuthMessage(fields), secretKey, { lowS: true, format: "compact" });
}

/** Accepts exactly one signature form: 64-byte compact with low S. */
export function verifyAuthSignature(
  signature: Uint8Array,
  fields: AuthMessageFields,
  publicKey: Uint8Array,
): boolean {
  if (signature.length !== SIGNATURE_BYTES || !isValidPublicKey(publicKey)) {
    return false;
  }
  try {
    return secp256k1.verify(signature, buildAuthMessage(fields), publicKey, { lowS: true, format: "compact" });
  } catch {
    return false;
  }
}
