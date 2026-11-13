/**
 * Rule labels in the reader's language. Policy rules are kept per version, because a rule's
 * description may change between versions and a decision is shown with the criteria it was made
 * under; the deterministic format rules are the same for every version.
 */
export type RuleLabels = {
  format: Record<string, string>;
  byVersion: Record<number, Record<string, string>>;
};

/** Label of a rule id for a decision made under `policyVersion` (format rules have no version). */
export function ruleLabel(labels: RuleLabels, ruleId: string, policyVersion: number | null): string {
  return labels.format[ruleId] ?? (policyVersion === null ? undefined : labels.byVersion[policyVersion]?.[ruleId]) ?? ruleId;
}
