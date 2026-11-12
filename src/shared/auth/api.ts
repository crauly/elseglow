import { z } from "zod";
import { fromBase64Url } from "./encoding";
import { decodePublicKey } from "./keys";
import { AUTH_PURPOSES, SIGNATURE_BYTES } from "./signing";

/** Wire format of the auth endpoints. Binary values travel as base64url without padding. */

const publicKeyText = z
  .string()
  .max(64)
  .refine((text) => decodePublicKey(text) !== null, "invalid public key");

const signatureText = z
  .string()
  .max(128)
  .refine((text) => fromBase64Url(text)?.length === SIGNATURE_BYTES, "invalid signature");

export const challengeRequestSchema = z.strictObject({
  purpose: z.enum(AUTH_PURPOSES),
  publicKey: publicKeyText,
});
export type ChallengeRequest = z.infer<typeof challengeRequestSchema>;

export const verifyRequestSchema = z.strictObject({
  challengeId: z.uuid(),
  nonce: z.string().max(64),
  publicKey: publicKeyText,
  signature: signatureText,
});
export type VerifyRequest = z.infer<typeof verifyRequestSchema>;

export const challengeResponseSchema = z.strictObject({
  challengeId: z.uuid(),
  nonce: z.string().max(64),
  expiresAtMs: z.number().int().nonnegative(),
});
export type ChallengeResponse = z.infer<typeof challengeResponseSchema>;

export const verifyResponseSchema = z.strictObject({ purpose: z.enum(AUTH_PURPOSES) });
export type VerifyResponse = z.infer<typeof verifyResponseSchema>;

/** Error codes the auth endpoints can answer with (a subset of the server error codes). */
export const AUTH_ERROR_CODES = [
  "unauthenticated",
  "forbidden",
  "origin_rejected",
  "not_found",
  "conflict",
  "validation_failed",
  "rate_limited",
] as const;
export const errorResponseSchema = z.strictObject({ error: z.enum(AUTH_ERROR_CODES) });
