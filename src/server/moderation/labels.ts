import "server-only";
import type { ISql } from "postgres";
import { getActivePolicyVersion, getPolicy } from "@/server/repositories/reviews";
import { t } from "@/shared/i18n/messages";
import { FORMAT_RULES } from "@/shared/moderation/format";
import type { Language } from "@/shared/posts/api";

/**
 * Labels for every rule id the owner may see: policy rules from the active version (their
 * single source is moderation_rules) and the deterministic format rules from the catalog.
 */
export async function ruleLabels(sql: ISql, locale: Language): Promise<Record<string, string>> {
  const { policy } = await getPolicy(sql, await getActivePolicyVersion(sql));
  return {
    ...Object.fromEntries(policy.rules.map((rule) => [rule.id, rule[locale]])),
    ...Object.fromEntries(FORMAT_RULES.map((rule) => [rule, t(locale, rule)])),
  };
}
