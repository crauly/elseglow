import "server-only";
import type { ISql } from "postgres";
import type { AuthPurpose } from "@/shared/auth/signing";

export const CHALLENGE_LIFETIME_SECONDS = 5 * 60;
/** Unconsumed, unexpired challenges allowed per public key at one time. */
export const MAX_OPEN_CHALLENGES_PER_KEY = 5;

export type IssuedChallengeRow = { id: string; expiresAt: Date };

/**
 * Inserts a challenge unless the key already has too many open ones, in one statement.
 * The database clock sets the expiry, matching the table's CHECK constraint.
 */
export async function insertChallenge(
  sql: ISql,
  input: { fingerprint: Uint8Array; nonceHash: Uint8Array; purpose: AuthPurpose },
): Promise<IssuedChallengeRow | undefined> {
  const [row] = await sql<[IssuedChallengeRow?]>`
    insert into app_private.auth_challenges (public_key_fingerprint, nonce_hash, purpose, expires_at)
    select ${input.fingerprint}, ${input.nonceHash}, ${input.purpose},
           now() + make_interval(secs => ${CHALLENGE_LIFETIME_SECONDS})
    where (
      select count(*) from app_private.auth_challenges
      where public_key_fingerprint = ${input.fingerprint} and consumed_at is null and expires_at > now()
    ) < ${MAX_OPEN_CHALLENGES_PER_KEY}
    returning id, expires_at as "expiresAt"
  `;
  return row;
}

/** Bounded cleanup of long-expired challenges so the table does not grow without limit. */
export async function pruneExpiredChallenges(sql: ISql): Promise<void> {
  await sql`
    delete from app_private.auth_challenges
    where id in (
      select id from app_private.auth_challenges where expires_at < now() - interval '1 day' limit 100
    )
  `;
}

export type ConsumedChallenge = { nonceHash: Buffer; purpose: AuthPurpose; expiresAt: Date };

/**
 * Spends the challenge if it is unspent, unexpired and was issued for this key. The single
 * conditional UPDATE is what makes concurrent attempts safe: only one can get a row back.
 * The purpose comes from the stored row, never from the client.
 */
export async function consumeChallenge(
  sql: ISql,
  input: { id: string; fingerprint: Uint8Array },
): Promise<ConsumedChallenge | undefined> {
  const [row] = await sql<[ConsumedChallenge?]>`
    update app_private.auth_challenges
    set consumed_at = now()
    where id = ${input.id}
      and consumed_at is null
      and expires_at > now()
      and public_key_fingerprint = ${input.fingerprint}
    returning nonce_hash as "nonceHash", purpose, expires_at as "expiresAt"
  `;
  return row;
}
