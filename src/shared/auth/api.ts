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

export type ChallengeResponse = { challengeId: string; nonce: string; expiresAtMs: number };
export type VerifyResponse = { purpose: (typeof AUTH_PURPOSES)[number] };
