import "server-only";
import type { ISql, Sql } from "postgres";
import type { AccountId } from "@/server/domain/accounts";
import type { Policy, PolicyExamples } from "@/server/moderation/contract";
import type { AdminQueue } from "@/shared/interactions";

const QUEUE_LIMIT = 50;
/** Upper bound for the batched histories of at most 2 x QUEUE_LIMIT posts (revisions and appeals per post are few). */
const HISTORY_LIMIT = 2000;

type HistoryRow = AdminQueue["held"][number]["history"][number] & { postId: string };

/**
 * Held posts (oldest first) and open reports, each with the post's whole review history, in
 * bounded queries: one for held posts, one for reports, one batch for the histories of both.
 */
export async function loadQueue(sql: ISql): Promise<AdminQueue> {
  const held = await sql<{ postId: string; body: string; language: "ja" | "en"; revision: number; policyVersion: number }[]>`
    select id as "postId", body, language, review_revision as revision, policy_version as "policyVersion" from app_private.posts
    where status = 'held' order by updated_at limit ${QUEUE_LIMIT}
  `;
  const reports = await sql<{ reportId: string; postId: string; body: string; postStatus: string; reason: AdminQueue["reports"][number]["reason"]; createdAt: Date }[]>`
    select r.id as "reportId", r.post_id as "postId", p.body, p.status as "postStatus", r.reason_code as reason, r.created_at as "createdAt"
    from app_private.reports r join app_private.posts p on p.id = r.post_id
    where r.status = 'pending' and p.status <> 'deleted'
    order by r.created_at limit ${QUEUE_LIMIT}
  `;
  const ids = [...new Set([...held.map((post) => post.postId), ...reports.map((report) => report.postId)])];
  const rows = ids.length
    ? await sql<(Omit<HistoryRow, "createdAt"> & { createdAt: Date })[]>`
        select post_id as "postId", source, decision, rule_ids as "ruleIds", reason, user_message as message, revision,
               policy_version as "policyVersion", created_at as "createdAt"
        from app_private.post_reviews where post_id = any(${ids}::uuid[]) order by created_at limit ${HISTORY_LIMIT}
      `
    : [];
  const historyOf = (postId: string) =>
    rows
      .filter((row) => row.postId === postId)
      .map((row) => ({
        source: row.source,
        decision: row.decision,
        ruleIds: row.ruleIds,
        reason: row.reason,
        message: row.message,
        revision: row.revision,
        policyVersion: row.policyVersion,
        createdAt: row.createdAt.toISOString(),
      }));
  return {
    held: held.map((post) => {
      const history = historyOf(post.postId);
      return { ...post, appealed: history.some((row) => row.source === "appeal"), history };
    }),
    reports: reports.map((report) => ({ ...report, createdAt: report.createdAt.toISOString(), history: historyOf(report.postId) })),
  };
}

export type Decision = {
  postId: string;
  from: "held" | "published";
  to: "published" | "rejected" | "unpublished";
  decision: "publish" | "reject" | "unpublish";
  ruleIds: string[];
  message: string | null;
  decidedBy: AccountId;
  /** For held posts: the revision the moderator read. A newer revision is a stale decision. */
  expectedRevision: number | null;
  /** When unpublishing from a report: that report must still be open in this transaction. */
  reportId: string | null;
};

/**
 * A moderator decision (TD v0.4 §2): a conditional update from the state the moderator saw, the
 * history row with the decider, and (for unpublishing) the post's open reports, in one
 * transaction. Returns "stale" when the post is no longer in that state or revision, or the report
 * was resolved meanwhile; nothing is overwritten (TD v0.5 §2). The rule check runs on the version
 * pinned to the post, inside the same transaction.
 */
export async function applyDecision(
  sql: Sql,
  decision: Decision,
  checkRules: (tx: ISql, policyVersion: number) => Promise<boolean>,
): Promise<"applied" | "stale" | "invalid_rules"> {
  return sql.begin(async (tx) => {
    const [post] = await tx<[{ revision: number; policyVersion: number }?]>`
      select review_revision as revision, policy_version as "policyVersion" from app_private.posts
      where id = ${decision.postId} and status = ${decision.from} for update
    `;
    if (!post) return "stale";
    if (decision.expectedRevision !== null && post.revision !== decision.expectedRevision) return "stale";
    if (decision.reportId !== null) {
      const [report] = await tx`
        select id from app_private.reports
        where id = ${decision.reportId} and post_id = ${decision.postId} and status = 'pending' for update
      `;
      if (!report) return "stale";
    }
    if (!(await checkRules(tx, post.policyVersion))) return "invalid_rules";
    await tx`update app_private.posts set status = ${decision.to} where id = ${decision.postId}`;
    await tx`
      insert into app_private.post_reviews (post_id, revision, source, decision, rule_ids, user_message, policy_version, decided_by)
      values (${decision.postId}, ${post.revision}, 'admin', ${decision.decision}, ${decision.ruleIds}::text[],
              ${decision.message}, ${post.policyVersion}, ${decision.decidedBy})
    `;
    if (decision.to === "unpublished") {
      await tx`
        update app_private.reports set status = 'resolved', resolution = 'unpublished', resolved_by = ${decision.decidedBy}, resolved_at = now()
        where post_id = ${decision.postId} and status = 'pending'
      `;
    }
    return "applied";
  });
}

/** Keeps a reported post: closes that report only, the post is unchanged (AC11). */
export async function keepReport(sql: ISql, reportId: string, decidedBy: AccountId): Promise<boolean> {
  const rows = await sql`
    update app_private.reports set status = 'resolved', resolution = 'kept', resolved_by = ${decidedBy}, resolved_at = now()
    where id = ${reportId} and status = 'pending' returning id
  `;
  return rows.length === 1;
}

export async function pendingReport(sql: ISql, reportId: string): Promise<{ postId: string } | undefined> {
  const [row] = await sql<[{ postId: string }?]>`
    select post_id as "postId" from app_private.reports where id = ${reportId} and status = 'pending'
  `;
  return row;
}

export async function readSettings(sql: ISql): Promise<Record<string, unknown>> {
  const rows = await sql<{ key: string; value: unknown }[]>`select key, value from app_private.app_settings`;
  return Object.fromEntries(rows.map((row) => [row.key, row.value]));
}

export async function writeSetting(sql: ISql, key: string, value: number): Promise<void> {
  await sql`
    update app_private.app_settings set value = ${sql.json(value)}, updated_at = now() where key = ${key}
  `;
}

/**
 * Adds a rule version and makes it the active one, retiring the previous one, atomically.
 * Two concurrent additions collide on the version key or the single-active index; the loser
 * gets undefined and nothing changes.
 */
export async function addActiveRuleVersion(sql: Sql, policy: Policy, examples: PolicyExamples): Promise<number | undefined> {
  return sql.begin(async (tx) => {
    const [{ next }] = await tx<[{ next: number }]>`
      select coalesce(max(version), 0) + 1 as next from app_private.moderation_rules
    `;
    await tx`update app_private.moderation_rules set status = 'retired' where status = 'active'`;
    await tx`
      insert into app_private.moderation_rules (version, status, policy, examples)
      values (${next}, 'active', ${tx.json(policy)}, ${tx.json(examples)})
    `;
    return next;
  }).catch((error: unknown) => {
    if ((error as { code?: string }).code === "23505") return undefined;
    throw error;
  });
}
