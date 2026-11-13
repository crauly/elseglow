import "server-only";
import type { ISql, Sql } from "postgres";
import type { AccountId } from "@/server/domain/accounts";
import type { InboxItem, ReactionCode, ReportReason } from "@/shared/interactions";

export async function getAppreciationLimit(sql: ISql): Promise<number> {
  const [row] = await sql<[{ value: unknown }?]>`
    select value from app_private.app_settings where key = 'appreciation_limit_per_post'
  `;
  if (typeof row?.value !== "number" || !Number.isInteger(row.value) || row.value <= 0) {
    throw new Error("app_settings.appreciation_limit_per_post is missing or invalid");
  }
  return row.value;
}

export type SendResult = "sent" | "limit_reached" | "not_found";

/**
 * Sends a thank-you within the cumulative limit per sender and post (AC10). The post row is
 * locked for the check and the insert, so concurrent sends cannot pass the limit together.
 */
export async function insertAppreciation(
  sql: Sql,
  input: { postId: string; senderId: AccountId; reaction: ReactionCode },
): Promise<SendResult> {
  return sql.begin(async (tx) => {
    const [post] = await tx`
      select id from app_private.posts where id = ${input.postId} and status = 'published' for update
    `;
    if (!post) return "not_found";
    const limit = await getAppreciationLimit(tx);
    const [{ sent }] = await tx<[{ sent: number }]>`
      select count(*)::int as sent from app_private.appreciations
      where post_id = ${input.postId} and sender_id = ${input.senderId}
    `;
    if (sent >= limit) return "limit_reached";
    await tx`
      insert into app_private.appreciations (post_id, sender_id, reaction_code)
      values (${input.postId}, ${input.senderId}, ${input.reaction})
    `;
    return "sent";
  });
}

/** The owner's received phrases per post, newest activity first, bounded, without senders. */
export async function inboxOf(sql: ISql, ownerId: AccountId, limit: number): Promise<InboxItem[]> {
  return sql<InboxItem[]>`
    select p.id as "postId", p.body, array_agg(distinct a.reaction_code) as reactions
    from app_private.posts p
    join app_private.appreciations a on a.post_id = p.id
    where p.owner_id = ${ownerId} and p.status <> 'deleted'
    group by p.id, p.body
    order by max(a.created_at) desc
    limit ${limit}
  `;
}

/** Files a report on a published post; a repeat while one is open is accepted without a new row. */
export async function insertReport(
  sql: ISql,
  input: { postId: string; reporterId: AccountId; reason: ReportReason },
): Promise<"filed" | "not_found"> {
  // One statement: the post must be published at the moment the report is stored. A repeat while
  // the earlier report is open is accepted without a second row.
  const [result] = await sql<[{ published: boolean }]>`
    with target as (
      select id from app_private.posts where id = ${input.postId} and status = 'published'
    ), inserted as (
      insert into app_private.reports (post_id, reporter_id, reason_code)
      select id, ${input.reporterId}, ${input.reason} from target
      on conflict do nothing
    )
    select exists (select 1 from target) as published
  `;
  return result?.published ? "filed" : "not_found";
}
