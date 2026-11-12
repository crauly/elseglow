import "server-only";
import type { ISql } from "postgres";
import type { AccountId } from "@/server/domain/accounts";
import type { FeedItem, Language, OwnPost, PostStatus } from "@/shared/posts/api";
import type { BackgroundId } from "@/shared/posts/backgrounds";

type OwnPostRow = {
  id: string;
  body: string;
  language: Language;
  backgroundId: string;
  status: PostStatus;
  createdAt: Date;
};

const toOwnPost = (row: OwnPostRow): OwnPost => ({ ...row, createdAt: row.createdAt.toISOString() });

export type InsertPostInput = {
  ownerId: AccountId;
  body: string;
  language: Language;
  backgroundId: BackgroundId;
  requestKey: string;
};

/**
 * Inserts the post, or does nothing when this owner already used the request key.
 * Returns the post with that key either way, plus whether it was created now.
 */
export async function insertPostOnce(
  sql: ISql,
  input: InsertPostInput,
): Promise<{ post: OwnPost; created: boolean; storedBody: string | null }> {
  const inserted = await sql<OwnPostRow[]>`
    insert into app_private.posts (owner_id, body, language, background_id, request_key)
    values (${input.ownerId}, ${input.body}, ${input.language}, ${input.backgroundId}, ${input.requestKey})
    on conflict (owner_id, request_key) do nothing
    returning id, body, language, background_id as "backgroundId", status, created_at as "createdAt"
  `;
  const [created] = inserted;
  if (created) {
    return { post: toOwnPost(created), created: true, storedBody: created.body };
  }
  const [existing] = await sql<[(Omit<OwnPostRow, "body"> & { body: string | null })?]>`
    select id, body, language, background_id as "backgroundId", status, created_at as "createdAt"
    from app_private.posts
    where owner_id = ${input.ownerId} and request_key = ${input.requestKey}
  `;
  if (!existing) {
    throw new Error("post with this request key vanished");
  }
  return {
    post: toOwnPost({ ...existing, body: existing.body ?? "" }),
    created: false,
    storedBody: existing.body,
  };
}

/** `createdAt` is the exact database timestamp as text (microseconds), not the ISO form shown. */
export type OwnPostsCursor = { createdAt: string; id: string };

export type OwnPostPage = { posts: OwnPost[]; lastCursor: OwnPostsCursor | null };

/** The owner's non-deleted posts, newest first, keyset-paginated and bounded. */
export async function listOwnPosts(
  sql: ISql,
  ownerId: AccountId,
  limit: number,
  after: OwnPostsCursor | null,
): Promise<OwnPostPage> {
  const rows = await sql<(OwnPostRow & { exactTime: string })[]>`
    select id, body, language, background_id as "backgroundId", status, created_at as "createdAt",
           created_at::text as "exactTime"
    from app_private.posts
    where owner_id = ${ownerId}
      and status <> 'deleted'
      ${after ? sql`and (created_at, id) < (${after.createdAt}::timestamptz, ${after.id}::uuid)` : sql``}
    order by created_at desc, id desc
    limit ${limit}
  `;
  const last = rows.at(-1);
  return {
    posts: rows.map((row) => toOwnPost({ id: row.id, body: row.body, language: row.language, backgroundId: row.backgroundId, status: row.status, createdAt: row.createdAt })),
    lastCursor: last ? { createdAt: last.exactTime, id: last.id } : null,
  };
}

/**
 * Deletes the owner's post: status deleted and the body erased in one statement (TD v0.6 C).
 * Returns false when there is no such post of this owner or it is already deleted.
 */
export async function deleteOwnPost(sql: ISql, ownerId: AccountId, postId: string): Promise<boolean> {
  const rows = await sql`
    update app_private.posts set status = 'deleted', body = null
    where id = ${postId} and owner_id = ${ownerId} and status <> 'deleted'
    returning id
  `;
  return rows.length === 1;
}

/**
 * Up to `limit` random published posts, using the partial index on random_key: two bounded
 * index range scans from a random start point, wrapping around. Only public fields are selected.
 */
export async function randomPublishedPosts(sql: ISql, limit: number, start: number): Promise<FeedItem[]> {
  return sql<FeedItem[]>`
    select id, body, language, "backgroundId" from (
      (select id, body, language, background_id as "backgroundId", 0 as part, random_key
       from app_private.posts where status = 'published' and random_key >= ${start}
       order by random_key limit ${limit})
      union all
      (select id, body, language, background_id as "backgroundId", 1 as part, random_key
       from app_private.posts where status = 'published' and random_key < ${start}
       order by random_key limit ${limit})
    ) as picked
    order by part, random_key
    limit ${limit}
  `;
}
