import "server-only";
import type { ISql, Sql } from "postgres";
import { appError, type AppError } from "@/server/errors";
import { examplesSchema, policySchema, type PinnedPolicy, type Policy } from "@/server/moderation/contract";
import { addActiveRuleVersion, applyDecision, keepReport, loadQueue, pendingReport, readSettings, writeSetting } from "@/server/repositories/admin";
import { allPolicies, getActivePolicyVersion, getPolicy } from "@/server/repositories/reviews";
import { requireAdmin, type Actor } from "@/server/services/authorization";
import { settingsSchema, type AdminDecisionRequest, type AdminQueue, type Settings } from "@/shared/interactions";
import { err, ok, type Result } from "@/shared/result";

/**
 * Moderator operations (TD v0.4 §2, TD v0.5 §1 7). Every function starts with requireAdmin on the
 * actor resolved from the session and the DB role on this request; there is no other path.
 */

export async function adminQueue(sql: ISql, actor: Actor): Promise<Result<AdminQueue, AppError>> {
  const admin = requireAdmin(actor);
  if (!admin.ok) return admin;
  return ok(await loadQueue(sql));
}

/** Rule ids must exist in the version pinned to the post. */
const rulesExist = (ruleIds: string[]) => async (tx: ISql, version: number) => {
  if (!ruleIds.length) return true;
  const known = new Set((await getPolicy(tx, version)).policy.rules.map((rule) => rule.id));
  return ruleIds.every((id) => known.has(id));
};

/**
 * Decides a held post (publish or reject) or unpublishes a published one. The decision applies
 * only to the state the moderator saw; if another decision came first, the answer is `conflict`
 * and the moderator reloads (TD v0.5 §2). AI results never reach this path.
 */
export async function decidePost(
  sql: Sql,
  actor: Actor,
  postId: string,
  request: AdminDecisionRequest,
  reportId: string | null = null,
): Promise<Result<void, AppError>> {
  const admin = requireAdmin(actor);
  if (!admin.ok) return admin;
  const ruleIds = request.decision === "publish" ? [] : [...new Set(request.ruleIds)];
  const plan =
    request.decision === "publish"
      ? { from: "held" as const, to: "published" as const }
      : request.decision === "reject"
        ? { from: "held" as const, to: "rejected" as const }
        : { from: "published" as const, to: "unpublished" as const };
  const result = await applyDecision(
    sql,
    {
      postId,
      ...plan,
      decision: request.decision,
      ruleIds,
      message: request.message?.length ? request.message : null,
      decidedBy: admin.value.accountId,
      // A published body never changes, so only held decisions carry the revision the moderator read.
      expectedRevision: request.decision === "unpublish" ? null : request.revision,
      reportId,
    },
    rulesExist(ruleIds),
  );
  if (result === "stale") return err(appError("conflict"));
  if (result === "invalid_rules") return err(appError("validation_failed"));
  return ok(undefined);
}

/** Resolves a report: keep the post, or unpublish it (which closes all its open reports). */
export async function resolveReport(
  sql: Sql,
  actor: Actor,
  reportId: string,
  resolution: "kept" | "unpublished",
): Promise<Result<void, AppError>> {
  const admin = requireAdmin(actor);
  if (!admin.ok) return admin;
  if (resolution === "kept") {
    return (await keepReport(sql, reportId, admin.value.accountId)) ? ok(undefined) : err(appError("conflict"));
  }
  const report = await pendingReport(sql, reportId);
  if (!report) return err(appError("conflict"));
  return decidePost(sql, actor, report.postId, { decision: "unpublish", ruleIds: [] }, reportId);
}

export async function getSettings(sql: ISql, actor: Actor): Promise<Result<Settings, AppError>> {
  const admin = requireAdmin(actor);
  if (!admin.ok) return admin;
  const raw = await readSettings(sql);
  return ok(settingsSchema.parse({ postPointLimit: raw.post_point_limit, appreciationLimitPerPost: raw.appreciation_limit_per_post }));
}

/** Point limit and thank-you limit, within their bounds (AC04, AC10). */
export async function updateSettings(sql: Sql, actor: Actor, input: Settings): Promise<Result<Settings, AppError>> {
  const admin = requireAdmin(actor);
  if (!admin.ok) return admin;
  const parsed = settingsSchema.safeParse(input);
  if (!parsed.success) return err(appError("validation_failed"));
  await sql.begin(async (tx) => {
    await writeSetting(tx, "post_point_limit", parsed.data.postPointLimit);
    await writeSetting(tx, "appreciation_limit_per_post", parsed.data.appreciationLimitPerPost);
  });
  return ok(parsed.data);
}

/**
 * Rule versions for the moderator screen: the rules of each version (a rejection cites the
 * version pinned to the post) and the active version's policy and examples as the starting point
 * for a new version.
 */
export async function ruleCatalog(
  sql: ISql,
  actor: Actor,
): Promise<Result<{ active: PinnedPolicy; rulesByVersion: Record<number, Policy["rules"]> }, AppError>> {
  const admin = requireAdmin(actor);
  if (!admin.ok) return admin;
  const [versions, activeVersion] = await Promise.all([allPolicies(sql), getActivePolicyVersion(sql)]);
  const active = versions.find((entry) => entry.version === activeVersion);
  if (!active) return err(appError("not_found"));
  return ok({ active, rulesByVersion: Object.fromEntries(versions.map((entry) => [entry.version, entry.policy.rules])) });
}

/** Adds a rule version and activates it (TD v0.2 §1): earlier versions stay for the posts pinned to them. */
export async function addRuleVersion(
  sql: Sql,
  actor: Actor,
  input: { policy: unknown; examples: unknown },
): Promise<Result<{ version: number }, AppError>> {
  const admin = requireAdmin(actor);
  if (!admin.ok) return admin;
  const policy = policySchema.safeParse(input.policy);
  const examples = examplesSchema.safeParse(input.examples);
  if (!policy.success || !examples.success) return err(appError("validation_failed"));
  const ids = policy.data.rules.map((rule) => rule.id);
  if (new Set(ids).size !== ids.length) return err(appError("validation_failed"));
  const version = await addActiveRuleVersion(sql, policy.data, examples.data);
  return version === undefined ? err(appError("conflict")) : ok({ version });
}
