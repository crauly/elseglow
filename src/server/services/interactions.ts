import "server-only";
import type { ISql, Sql } from "postgres";
import { appError, type AppError } from "@/server/errors";
import { inboxOf, insertAppreciation, insertReport } from "@/server/repositories/interactions";
import { requireAccount, type Actor } from "@/server/services/authorization";
import type { InboxItem, ReactionCode, ReportReason } from "@/shared/interactions";
import { err, ok, type Result } from "@/shared/result";

export const INBOX_LIMIT = 50;

/**
 * A fixed thank-you to a published post (AC10). At the limit nothing is added and the answer is
 * `conflict`, which the screen turns into a gentle "already sent" message.
 */
export async function sendThanks(
  sql: Sql,
  actor: Actor,
  postId: string,
  reaction: ReactionCode,
): Promise<Result<void, AppError>> {
  const account = requireAccount(actor);
  if (!account.ok) return account;
  const result = await insertAppreciation(sql, { postId, senderId: account.value.accountId, reaction });
  if (result === "not_found") return err(appError("not_found"));
  if (result === "limit_reached") return err(appError("conflict"));
  return ok(undefined);
}

/** What reached the owner's posts, batched, without senders or counts (AC10). */
export async function thanksInbox(sql: ISql, actor: Actor): Promise<Result<InboxItem[], AppError>> {
  const account = requireAccount(actor);
  if (!account.ok) return account;
  return ok(await inboxOf(sql, account.value.accountId, INBOX_LIMIT));
}

/** A report with a fixed reason (AC11). It is only recorded: the post's status never changes here. */
export async function reportPost(
  sql: ISql,
  actor: Actor,
  postId: string,
  reason: ReportReason,
): Promise<Result<void, AppError>> {
  const account = requireAccount(actor);
  if (!account.ok) return account;
  const result = await insertReport(sql, { postId, reporterId: account.value.accountId, reason });
  return result === "filed" ? ok(undefined) : err(appError("not_found"));
}
