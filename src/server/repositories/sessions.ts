import "server-only";
import type { ISql } from "postgres";
import type { AccountId, SessionId } from "@/server/domain/accounts";

export type ActiveSessionRow = {
  sessionId: SessionId;
  accountId: AccountId;
  role: string;
};

/** Returns the session only if it exists, is not revoked and has not expired at `now`. */
export async function findActiveSessionByTokenHash(
  sql: ISql,
  tokenHash: Buffer,
  now: Date,
): Promise<ActiveSessionRow | undefined> {
  const [row] = await sql<[ActiveSessionRow?]>`
    select s.id as "sessionId", a.id as "accountId", a.role
    from app_private.sessions s
    join app_private.accounts a on a.id = s.account_id
    where s.token_hash = ${tokenHash}
      and s.revoked_at is null
      and s.expires_at > ${now}::timestamptz
  `;
  return row;
}

/** Creates a session that lives `lifetimeSeconds` by the database clock. Only the token hash is stored. */
export async function insertSession(
  sql: ISql,
  input: { accountId: AccountId; tokenHash: Buffer; lifetimeSeconds: number },
): Promise<{ id: SessionId; expiresAt: Date }> {
  const [row] = await sql<[{ id: SessionId; expiresAt: Date }]>`
    insert into app_private.sessions (account_id, token_hash, expires_at)
    values (${input.accountId}, ${input.tokenHash}, now() + make_interval(secs => ${input.lifetimeSeconds}))
    returning id, expires_at as "expiresAt"
  `;
  return row;
}

/** Revokes one session; a revoked session cannot be revived (database trigger). */
export async function revokeSession(sql: ISql, sessionId: SessionId): Promise<void> {
  await sql`
    update app_private.sessions set revoked_at = now() where id = ${sessionId} and revoked_at is null
  `;
}
