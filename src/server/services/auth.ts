import "server-only";
import { createHash, randomBytes } from "node:crypto";
import type { Sql } from "postgres";
import { generateSessionToken, hashSessionToken, SESSION_MAX_AGE_SECONDS } from "@/server/auth/session-token";
import type { AccountId } from "@/server/domain/accounts";
import { appError, type AppError } from "@/server/errors";
import { findAccountIdByPublicKey, insertAccount } from "@/server/repositories/accounts";
import { consumeChallenge, insertChallenge, pruneExpiredChallenges } from "@/server/repositories/challenges";
import { insertSession } from "@/server/repositories/sessions";
import { bytesEqual, fromBase64Url, toBase64Url } from "@/shared/auth/encoding";
import { publicKeyFingerprint } from "@/shared/auth/keys";
import { verifyAuthSignature, type AuthPurpose } from "@/shared/auth/signing";
import { err, ok, type Result } from "@/shared/result";

const NONCE_BYTES = 32;

export type IssuedChallenge = {
  challengeId: string;
  /** base64url of the 32-byte nonce. Only its hash is stored. */
  nonce: string;
  expiresAtMs: number;
};

/**
 * Step 1 of sign-up and sign-in: a random, single-use, five-minute challenge for one public key.
 * Issuing reveals nothing about whether the key is registered. The number of open challenges
 * per key is bounded (TD v0.3 §2 asks for rate limits; per-client limits need a decision).
 */
export async function issueChallenge(
  sql: Sql,
  input: { purpose: AuthPurpose; publicKey: Uint8Array },
): Promise<Result<IssuedChallenge, AppError>> {
  const nonce = randomBytes(NONCE_BYTES);
  const row = await insertChallenge(sql, {
    fingerprint: publicKeyFingerprint(input.publicKey),
    nonceHash: createHash("sha256").update(nonce).digest(),
    purpose: input.purpose,
  });
  if (!row) {
    return err(appError("rate_limited"));
  }
  await pruneExpiredChallenges(sql);
  return ok({ challengeId: row.id, nonce: toBase64Url(nonce), expiresAtMs: row.expiresAt.getTime() });
}

export type VerifyInput = {
  challengeId: string;
  nonce: string;
  publicKey: Uint8Array;
  signature: Uint8Array;
};

export type VerifiedSession = {
  accountId: AccountId;
  purpose: AuthPurpose;
  /** Raw token for the cookie. It is returned once and never stored. */
  sessionToken: string;
  maxAgeSeconds: number;
};

/**
 * Step 2: spend the challenge, check the signature and then register or sign in, in one
 * transaction. The challenge is spent by any attempt, valid or not, so a challenge can never
 * be tried twice. All failures to authenticate look the same to the caller.
 * `origin` is the server's own configured origin, never a value from the request.
 */
export async function verifyChallenge(
  sql: Sql,
  input: VerifyInput,
  origin: string,
): Promise<Result<VerifiedSession, AppError>> {
  const nonce = fromBase64Url(input.nonce);
  if (!nonce || nonce.length !== NONCE_BYTES) {
    return err(appError("validation_failed"));
  }
  const fingerprint = publicKeyFingerprint(input.publicKey);

  return sql.begin(async (tx): Promise<Result<VerifiedSession, AppError>> => {
    const challenge = await consumeChallenge(tx, { id: input.challengeId, fingerprint });
    if (!challenge) {
      return err(appError("unauthenticated"));
    }
    const nonceMatches = bytesEqual(new Uint8Array(createHash("sha256").update(nonce).digest()), challenge.nonceHash);
    const signatureValid =
      nonceMatches &&
      verifyAuthSignature(
        input.signature,
        {
          origin,
          purpose: challenge.purpose,
          challengeId: input.challengeId,
          nonce: input.nonce,
          expiresAtMs: challenge.expiresAt.getTime(),
        },
        input.publicKey,
      );
    if (!signatureValid) {
      // Commit, so the spent challenge stays spent.
      return err(appError("unauthenticated"));
    }

    // Only the holder of the private key gets here, so telling them the key is already
    // registered discloses nothing to anyone else.
    let accountId: AccountId | undefined;
    if (challenge.purpose === "register") {
      accountId = await insertAccount(tx, input.publicKey);
      if (!accountId) {
        return err(appError("conflict"));
      }
    } else {
      accountId = await findAccountIdByPublicKey(tx, input.publicKey);
      if (!accountId) {
        return err(appError("unauthenticated"));
      }
    }

    const sessionToken = generateSessionToken();
    await insertSession(tx, {
      accountId,
      tokenHash: hashSessionToken(sessionToken),
      lifetimeSeconds: SESSION_MAX_AGE_SECONDS,
    });
    return ok({ accountId, purpose: challenge.purpose, sessionToken, maxAgeSeconds: SESSION_MAX_AGE_SECONDS });
  });
}
