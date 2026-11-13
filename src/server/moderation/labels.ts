import "server-only";
import type { ISql } from "postgres";
import { allPolicies } from "@/server/repositories/reviews";
import { t } from "@/shared/i18n/messages";
import { FORMAT_RULES } from "@/shared/moderation/format";
import type { RuleLabels } from "@/shared/moderation/labels";
import type { Language } from "@/shared/posts/api";

/**
 * Labels for every rule id the owner may see: the policy rules of each version, kept apart so a
 * decision is shown with the criteria of the version it was made under (the single source is
 * moderation_rules), and the deterministic format rules from the catalog.
 */
export async function ruleLabels(sql: ISql, locale: Language): Promise<RuleLabels> {
  const policies = await allPolicies(sql);
  return {
    format: Object.fromEntries(FORMAT_RULES.map((rule) => [rule, t(locale, rule)])),
    byVersion: Object.fromEntries(
      policies.map(({ version, policy }) => [version, Object.fromEntries(policy.rules.map((rule) => [rule.id, rule[locale]]))]),
    ),
  };
}
