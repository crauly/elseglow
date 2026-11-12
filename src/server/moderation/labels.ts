import "server-only";
import type { ISql } from "postgres";
import { allPolicies } from "@/server/repositories/reviews";
import { t } from "@/shared/i18n/messages";
import { FORMAT_RULES } from "@/shared/moderation/format";
import type { Language } from "@/shared/posts/api";

/**
 * Labels for every rule id the owner may see: policy rules of every version, newer versions
 * winning (a post keeps the rules it was reviewed under; the single source is moderation_rules),
 * and the deterministic format rules from the catalog.
 */
export async function ruleLabels(sql: ISql, locale: Language): Promise<Record<string, string>> {
  const policies = await allPolicies(sql);
  return {
    ...Object.fromEntries(policies.flatMap(({ policy }) => policy.rules.map((rule) => [rule.id, rule[locale]]))),
    ...Object.fromEntries(FORMAT_RULES.map((rule) => [rule, t(locale, rule)])),
  };
}
