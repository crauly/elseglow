import "server-only";
import { createHash, randomBytes } from "node:crypto";

/** HttpOnly cookie that carries the session token. `__Host-` requires Secure, Path=/ and no Domain. */
export const SESSION_COOKIE_NAME = "__Host-elseglow_session";

/** Initial design value: max 7 days (TD v0.3 §4). */
export const SESSION_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;

const TOKEN_BYTES = 32;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/** Random session token, base64url without padding. Only its hash is stored. */
export function generateSessionToken(): string {
  return randomBytes(TOKEN_BYTES).toString("base64url");
}

/** Rejects anything that is not the exact token shape before it reaches the database. */
export function isWellFormedSessionToken(token: string): boolean {
  return TOKEN_PATTERN.test(token);
}

/**
 * SHA-256 of the token. Sessions are looked up by this hash through a unique index,
 * so the raw token is never compared and never stored.
 */
export function hashSessionToken(token: string): Buffer {
  return createHash("sha256").update(token, "utf8").digest();
}
