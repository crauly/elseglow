import "server-only";
import type { ISql, Sql } from "postgres";
import type { AccountId } from "@/server/domain/accounts";
import { examplesSchema, policySchema, type PinnedPolicy } from "@/server/moderation/contract";
import type { Language } from "@/shared/posts/api";

function parsePolicy(row: { version: number; policy: unknown; examples: unknown }): PinnedPolicy {
  return { version: row.version, policy: policySchema.parse(row.policy), examples: examplesSchema.parse(row.examples) };
}

export async function getActivePolicyVersion(sql: ISql): Promise<number> {
  const [row] = await sql<[{ version: number }?]>`
    select version from app_private.moderation_rules where status = 'active'
  `;
  if (!row) throw new Error("no active moderation rules");
  return row.version;
}

export async function getPolicy(sql: ISql, version: number): Promise<PinnedPolicy> {
  const [row] = await sql<[{ version: number; policy: unknown; examples: unknown }?]>`
    select version, policy, examples from app_private.moderation_rules where version = ${version}
  `;
  if (!row) throw new Error(`moderation rules v${version} not found`);
  return parsePolicy(row);
}

/** Every rule version, oldest first (bounded: versions are added by admins only). */
export async function allPolicies(sql: ISql): Promise<PinnedPolicy[]> {
  const rows = await sql<{ version: number; policy: unknown; examples: unknown }[]>`
    select version, policy, examples from app_private.moderation_rules order by version limit 1000
  `;
  return rows.map(parsePolicy);
}

export type Lease = {
  attemptId: string;
  revision: number;
  body: string;
  language: Language;
  policyVersion: number;
};

/**
 * Takes the review lease in one conditional update (TD v0.2 §3): only a `reviewing` post with no
 * live lease can be leased, so of concurrent attempts exactly one gets a row back.
 */
export async function acquireLease(sql: ISql, postId: string, leaseSeconds: number): Promise<Lease | undefined> {
  const [row] = await sql<[Lease?]>`
    update app_private.posts
    set review_attempt_id = gen_random_uuid(), review_lease_until = now() + make_interval(secs => ${leaseSeconds})
    where id = ${postId}
      and status = 'reviewing'
      and (review_lease_until is null or review_lease_until < now())
    returning review_attempt_id as "attemptId", review_revision as revision, body, language,
              policy_version as "policyVersion"
  `;
  return row;
}

/** Releases a lease after a failed attempt, only if it is still this attempt's. */
export async function releaseLease(sql: ISql, postId: string, attemptId: string): Promise<void> {
  await sql`
    update app_private.posts set review_attempt_id = null, review_lease_until = null
    where id = ${postId} and review_attempt_id = ${attemptId}
  `;
}

export type AiResult = {
  postId: string;
  revision: number;
  attemptId: string;
  policyVersion: number;
  decision: "publish" | "reject" | "hold";
  ruleIds: string[];
  certainty: "certain" | "presumed" | null;
  reason: string;
  userMessage: string | null;
};

const STATUS_FOR = { publish: "published", reject: "rejected", hold: "held" } as const;

/**
 * Applies an AI result only if the post is still `reviewing` at the same revision with the same
 * attempt (TD v0.2 §3), together with its history row, in one transaction. A late answer after a
 * deletion, revision, admin decision or lease takeover matches nothing and is dropped.
 */
export async function applyAiResult(sql: Sql, result: AiResult): Promise<boolean> {
  return sql.begin(async (tx) => {
    const updated = await tx`
      update app_private.posts
      set status = ${STATUS_FOR[result.decision]}, review_attempt_id = null, review_lease_until = null
      where id = ${result.postId}
        and status = 'reviewing'
        and review_revision = ${result.revision}
        and review_attempt_id = ${result.attemptId}
      returning id
    `;
    if (updated.length !== 1) return false;
    await tx`
      insert into app_private.post_reviews
        (post_id, revision, source, decision, rule_ids, reason, user_message, certainty, policy_version, attempt_id)
      values (${result.postId}, ${result.revision}, 'ai', ${result.decision}, ${result.ruleIds}::text[],
              ${result.reason}, ${result.userMessage}, ${result.certainty}, ${result.policyVersion}, ${result.attemptId})
    `;
    return true;
  });
}

/** Owner revision of a rejected draft: new body, next revision, current rules, back to review. */
export async function reviseRejected(
  sql: ISql,
  ownerId: AccountId,
  postId: string,
  body: string,
  policyVersion: number,
): Promise<boolean> {
  const rows = await sql`
    update app_private.posts
    set status = 'reviewing', body = ${body}, review_revision = review_revision + 1, policy_version = ${policyVersion}
    where id = ${postId} and owner_id = ${ownerId} and status = 'rejected'
    returning id
  `;
  return rows.length === 1;
}

class AppealExistsError extends Error {}

/**
 * Owner appeal of a rejection: rejected -> held with an appeal record, in one transaction.
 * Returns false when the post is not the owner's rejected post, when this revision was already
 * appealed, or when a moderator made the rejection: the appeal goes to a moderator, so a
 * moderator's own decision offers rewriting only (step E).
 */
export async function appealRejected(sql: Sql, ownerId: AccountId, postId: string): Promise<boolean> {
  return sql.begin(async (tx) => {
    const [row] = await tx<[{ revision: number; policyVersion: number }?]>`
      update app_private.posts set status = 'held'
      where id = ${postId} and owner_id = ${ownerId} and status = 'rejected'
      returning review_revision as revision, policy_version as "policyVersion"
    `;
    if (!row) return false;
    const [decidedByModerator] = await tx`
      select 1 from app_private.post_reviews
      where post_id = ${postId} and revision = ${row.revision} and source = 'admin'
    `;
    if (decidedByModerator) throw new AppealExistsError();
    // One appeal per revision (unique index): a repeat is a conflict, not a server error.
    const inserted = await tx`
      insert into app_private.post_reviews (post_id, revision, source, decision, policy_version)
      values (${postId}, ${row.revision}, 'appeal', 'appeal', ${row.policyVersion})
      on conflict do nothing
      returning id
    `;
    if (inserted.length !== 1) throw new AppealExistsError();
    return true;
  }).catch((error: unknown) => {
    if (error instanceof AppealExistsError) return false;
    throw error;
  });
}

export type LatestReview = {
  postId: string;
  source: "ai" | "appeal" | "admin";
  decision: string;
  ruleIds: string[];
  certainty: "certain" | "presumed" | null;
  message: string | null;
  policyVersion: number;
};

/** The newest AI or admin decision per post, for a bounded set of posts, in one query. */
export async function latestDecisions(sql: ISql, postIds: string[]): Promise<Map<string, LatestReview>> {
  if (!postIds.length) return new Map();
  const rows = await sql<LatestReview[]>`
    select distinct on (post_id) post_id as "postId", source, decision, rule_ids as "ruleIds", certainty, user_message as message,
           policy_version as "policyVersion"
    from app_private.post_reviews
    where post_id = any(${postIds}::uuid[]) and source in ('ai', 'admin')
    order by post_id, created_at desc
  `;
  return new Map(rows.map((row) => [row.postId, row]));
}
