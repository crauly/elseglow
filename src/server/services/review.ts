import "server-only";
import type { ISql, Sql } from "postgres";
import type { AccountId } from "@/server/domain/accounts";
import { appError, type AppError } from "@/server/errors";
import { validateReviewOutput } from "@/server/moderation/contract";
import { unconfiguredProvider, type ModerationProvider } from "@/server/moderation/provider";
import { getOwnPost } from "@/server/repositories/posts";
import {
  acquireLease,
  appealRejected,
  applyAiResult,
  getActivePolicyVersion,
  getPolicy,
  latestDecisions,
  releaseLease,
  reviseRejected,
} from "@/server/repositories/reviews";
import { getPostPointLimit } from "@/server/repositories/settings";
import { requireAccount, type Actor } from "@/server/services/authorization";
import { checkFormat } from "@/shared/moderation/format";
import type { OwnPost, OwnPostBase } from "@/shared/posts/api";
import { normalizePostBody, pointUsage } from "@/shared/posts/points";
import { err, ok, type Result } from "@/shared/result";

/** AI call timeout, shorter than the lease so a stuck attempt can never outlive it (TD v0.2 §3). */
export const AI_TIMEOUT_MS = 8_000;
export const REVIEW_LEASE_SECONDS = 30;

export type ReviewOptions = { provider?: ModerationProvider; timeoutMs?: number };

/**
 * One review attempt (Architecture v0.3, TD v0.2 §3): take the lease, call the provider outside
 * any transaction with a timeout, validate, then apply only if nothing changed meanwhile.
 * Every failure keeps the post `reviewing` and releases the lease; nothing is ever published by
 * a failure. Returns without effect when another attempt holds the lease or the post moved on.
 */
export async function runReview(sql: Sql, postId: string, options: ReviewOptions = {}): Promise<void> {
  const provider = options.provider ?? unconfiguredProvider;
  const lease = await acquireLease(sql, postId, REVIEW_LEASE_SECONDS);
  if (!lease) return;

  const policy = await getPolicy(sql, lease.policyVersion);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? AI_TIMEOUT_MS);
  let raw: unknown;
  try {
    raw = await Promise.race([
      provider.review({ body: lease.body, language: lease.language, policy }, controller.signal),
      new Promise((_resolve, reject) => {
        controller.signal.addEventListener("abort", () => reject(new Error("moderation timeout")), { once: true });
      }),
    ]);
  } catch {
    await releaseLease(sql, postId, lease.attemptId);
    return;
  } finally {
    clearTimeout(timer);
  }

  const decision = validateReviewOutput(raw, policy);
  if (!decision.ok) {
    await releaseLease(sql, postId, lease.attemptId);
    return;
  }
  const applied = await applyAiResult(sql, {
    postId,
    revision: lease.revision,
    attemptId: lease.attemptId,
    policyVersion: lease.policyVersion,
    decision: decision.value.decision,
    ruleIds: decision.value.rule_ids,
    certainty: decision.value.certainty,
    reason: decision.value.reason,
    userMessage: decision.value.user_message,
  });
  if (!applied) {
    // The post moved on (deleted, revised, decided) or the lease was taken over: drop the answer.
    await releaseLease(sql, postId, lease.attemptId);
  }
}

/** Adds the latest AI or admin decision to each post, with one query for the whole list. */
export async function withLatestReview(sql: ISql, posts: OwnPostBase[]): Promise<OwnPost[]> {
  const latest = await latestDecisions(sql, posts.map((post) => post.id));
  return posts.map((post) => {
    const review = latest.get(post.id);
    return {
      ...post,
      review:
        review && (review.source === "ai" || review.source === "admin")
          ? {
              source: review.source,
              decision: review.decision,
              ruleIds: review.ruleIds,
              certainty: review.certainty,
              message: review.message,
              policyVersion: review.policyVersion,
            }
          : null,
    };
  });
}

async function ownPostView(sql: ISql, ownerId: AccountId, postId: string): Promise<Result<OwnPost, AppError>> {
  const post = await getOwnPost(sql, ownerId, postId);
  if (!post) return err(appError("not_found"));
  const [decorated] = await withLatestReview(sql, [post]);
  return decorated ? ok(decorated) : err(appError("not_found"));
}

/** Deterministic checks shared by new posts and revisions; the text is never changed. */
export async function checkPostText(sql: ISql, body: string): Promise<Result<void, AppError>> {
  if (!body) return err(appError("validation_failed"));
  const limit = await getPostPointLimit(sql);
  if (!pointUsage(body, limit).withinLimit) return err(appError("validation_failed"));
  const rules = checkFormat(body);
  return rules.length ? err(appError("validation_failed", rules)) : ok(undefined);
}

/** Owner retry of a review that did not finish (TD v0.5 §2). Only `reviewing`, only the owner. */
export async function retryReview(
  sql: Sql,
  actor: Actor,
  postId: string,
  options: ReviewOptions = {},
): Promise<Result<OwnPost, AppError>> {
  const account = requireAccount(actor);
  if (!account.ok) return account;
  const post = await getOwnPost(sql, account.value.accountId, postId);
  if (!post) return err(appError("not_found"));
  if (post.status !== "reviewing") return err(appError("conflict"));
  await runReview(sql, postId, options);
  return ownPostView(sql, account.value.accountId, postId);
}

/** Owner revision of a rejected draft (AC07): a new revision under the current rules, reviewed again. */
export async function revisePost(
  sql: Sql,
  actor: Actor,
  postId: string,
  input: { body: string },
  options: ReviewOptions = {},
): Promise<Result<OwnPost, AppError>> {
  const account = requireAccount(actor);
  if (!account.ok) return account;
  const body = normalizePostBody(input.body);
  const checked = await checkPostText(sql, body);
  if (!checked.ok) return checked;
  const post = await getOwnPost(sql, account.value.accountId, postId);
  if (!post) return err(appError("not_found"));
  const revised = await reviseRejected(sql, account.value.accountId, postId, body, await getActivePolicyVersion(sql));
  if (!revised) return err(appError("conflict"));
  await runReview(sql, postId, options);
  return ownPostView(sql, account.value.accountId, postId);
}

/** Owner appeal of a rejection (AC07, TD v0.4 §3): rejected -> held for a moderator, once per revision. */
export async function appealPost(sql: Sql, actor: Actor, postId: string): Promise<Result<OwnPost, AppError>> {
  const account = requireAccount(actor);
  if (!account.ok) return account;
  const post = await getOwnPost(sql, account.value.accountId, postId);
  if (!post) return err(appError("not_found"));
  if (!(await appealRejected(sql, account.value.accountId, postId))) return err(appError("conflict"));
  return ownPostView(sql, account.value.accountId, postId);
}
