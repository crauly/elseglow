import "server-only";
import type { ISql } from "postgres";
import { getActivePolicyVersion, getPolicy } from "@/server/repositories/reviews";
import { getPostPointLimit } from "@/server/repositories/settings";
import { t } from "@/shared/i18n/messages";
import { FORMAT_RULES } from "@/shared/moderation/format";
import type { Language } from "@/shared/posts/api";

/** What the public rules page shows: the active rule version as published to readers. */
export type PublicRules = {
  version: number;
  purpose: string;
  /** Labels of the active policy rules, in the reader's language. */
  rules: string[];
  /** Labels of the deterministic format rules checked before any AI review. */
  formatRules: string[];
  pointLimit: number;
};

/**
 * The active rules for the public rules page, read from the same moderation_rules row the review
 * uses, so the page never drifts from what is applied. Only the purpose and the rule labels are
 * returned: the AI instructions and the examples stay internal.
 */
export async function publicRules(sql: ISql, locale: Language): Promise<PublicRules> {
  const version = await getActivePolicyVersion(sql);
  const { policy } = await getPolicy(sql, version);
  return {
    version,
    purpose: policy.purpose[locale],
    rules: policy.rules.map((rule) => rule[locale]),
    formatRules: FORMAT_RULES.map((rule) => t(locale, rule)),
    pointLimit: await getPostPointLimit(sql),
  };
}
