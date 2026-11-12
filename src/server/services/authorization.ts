import "server-only";
import type { ISql } from "postgres";
import { hashSessionToken, isWellFormedSessionToken } from "@/server/auth/session-token";
import { isAccountRole, type AccountId, type AccountRole, type SessionId } from "@/server/domain/accounts";
import { appError, type AppError } from "@/server/errors";
import { findActiveSessionByTokenHash } from "@/server/repositories/sessions";
import { err, ok, type Result } from "@/shared/result";

export type AnonymousActor = { kind: "anonymous" };
export type AccountActor = {
  kind: "account";
  accountId: AccountId;
  sessionId: SessionId;
  role: AccountRole;
};
export type Actor = AnonymousActor | AccountActor;

const ANONYMOUS: AnonymousActor = { kind: "anonymous" };

/**
 * The only way to turn a request credential into an actor.
 * Account id and role always come from the database, never from client input.
 */
export async function resolveActor(
  sql: ISql,
  sessionToken: string | undefined,
  now: Date = new Date(),
): Promise<Actor> {
  if (!sessionToken || !isWellFormedSessionToken(sessionToken)) {
    return ANONYMOUS;
  }
  const session = await findActiveSessionByTokenHash(sql, hashSessionToken(sessionToken), now);
  if (!session || !isAccountRole(session.role)) {
    return ANONYMOUS;
  }
  return {
    kind: "account",
    accountId: session.accountId,
    sessionId: session.sessionId,
    role: session.role,
  };
}

export function requireAccount(actor: Actor): Result<AccountActor, AppError> {
  return actor.kind === "account" ? ok(actor) : err(appError("unauthenticated"));
}

/** Admin rights come from the role read with the session on this request. */
export function requireAdmin(actor: Actor): Result<AccountActor, AppError> {
  if (actor.kind !== "account") {
    return err(appError("unauthenticated"));
  }
  return actor.role === "admin" ? ok(actor) : err(appError("forbidden"));
}
