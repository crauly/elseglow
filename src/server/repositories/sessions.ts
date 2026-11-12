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
