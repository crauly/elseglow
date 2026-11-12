import "server-only";
import { randomInt } from "node:crypto";
import type { ISql, Sql } from "postgres";
import { z } from "zod";
import { appError, type AppError } from "@/server/errors";
import { requireAccount, type Actor } from "@/server/services/authorization";
import {
  deleteOwnPost,
  insertPostOnce,
  listOwnPosts,
  randomPublishedPosts,
  type OwnPostsCursor,
} from "@/server/repositories/posts";
import { getPostPointLimit } from "@/server/repositories/settings";
import type { CreatePostRequest, FeedItem, OwnPost, OwnPostsResponse } from "@/shared/posts/api";
import { BACKGROUND_IDS, isBackgroundId, type BackgroundId } from "@/shared/posts/backgrounds";
import { normalizePostBody, pointUsage } from "@/shared/posts/points";
import { err, ok, type Result } from "@/shared/result";

export const FEED_BATCH_SIZE = 10;
export const OWN_POSTS_PAGE_SIZE = 20;

/** Uniform choice among the 6 backgrounds when the author did not choose (UI Design Pack). */
function pickBackground(): BackgroundId {
  const id = BACKGROUND_IDS[randomInt(BACKGROUND_IDS.length)];
  if (!id) throw new Error("no backgrounds configured");
  return id;
}

/**
 * Creates a post in `reviewing` (it is not public until review, step D). The client never
 * supplies status or owner. A retry with the same request key returns the existing post;
 * the same key with a different text is a conflict, so a post is never swapped (TD v0.2 §3).
 */
export async function createPost(
  sql: Sql,
  actor: Actor,
  input: CreatePostRequest,
): Promise<Result<{ post: OwnPost; created: boolean }, AppError>> {
  const account = requireAccount(actor);
  if (!account.ok) return account;

  const body = normalizePostBody(input.body);
  if (!body) return err(appError("validation_failed"));
  if (input.backgroundId !== undefined && !isBackgroundId(input.backgroundId)) {
    return err(appError("validation_failed"));
  }

  const limit = await getPostPointLimit(sql);
  if (!pointUsage(body, limit).withinLimit) return err(appError("validation_failed"));

  const result = await insertPostOnce(sql, {
    ownerId: account.value.accountId,
    body,
    language: input.language,
    backgroundId: input.backgroundId ?? pickBackground(),
    requestKey: input.requestKey,
  });
  if (!result.created && result.storedBody !== body) {
    return err(appError("conflict"));
  }
  return ok({ post: result.post, created: result.created });
}

const cursorSchema = z.strictObject({
  // PostgreSQL timestamptz text, e.g. 2026-11-13 07:15:00.123456+00
  createdAt: z.string().regex(/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(\.\d{1,6})?([+-]\d{2}(:?\d{2})?|Z)$/),
  id: z.uuid(),
});

function encodeCursor(cursor: OwnPostsCursor): string {
  return Buffer.from(JSON.stringify(cursor)).toString("base64url");
}

function decodeCursor(cursor: string): OwnPostsCursor | null {
  try {
    const parsed = cursorSchema.safeParse(JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** The owner's own history (AC09): body, time and status of each non-deleted post. */
export async function ownPosts(
  sql: ISql,
  actor: Actor,
  cursor: string | null,
): Promise<Result<OwnPostsResponse, AppError>> {
  const account = requireAccount(actor);
  if (!account.ok) return account;
  const after = cursor === null ? null : decodeCursor(cursor);
  if (cursor !== null && !after) return err(appError("validation_failed"));

  // Fetch one extra row to know whether another page exists.
  const page = await listOwnPosts(sql, account.value.accountId, OWN_POSTS_PAGE_SIZE, after);
  const more = page.lastCursor ? await listOwnPosts(sql, account.value.accountId, 1, page.lastCursor) : null;
  return ok({
    items: page.posts,
    nextCursor: more && more.posts.length && page.lastCursor ? encodeCursor(page.lastCursor) : null,
  });
}

/** Owner deletion: final, erases the body. Someone else's post looks the same as no post. */
export async function deletePost(sql: ISql, actor: Actor, postId: string): Promise<Result<void, AppError>> {
  const account = requireAccount(actor);
  if (!account.ok) return account;
  return (await deleteOwnPost(sql, account.value.accountId, postId)) ? ok(undefined) : err(appError("not_found"));
}

/** Public, no login: a random batch of published posts with public fields only (AC01, AC02). */
export async function publicFeed(sql: ISql): Promise<FeedItem[]> {
  return randomPublishedPosts(sql, FEED_BATCH_SIZE, Math.random());
}
