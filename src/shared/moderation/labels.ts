/**
 * Rule labels in the reader's language. Policy rules are kept per version, because a rule's
 * description may change between versions and a decision is shown with the criteria it was made
 * under; the deterministic format rules are the same for every version.
 */
export type RuleLabels = {
  format: Record<string, string>;
  byVersion: Record<number, Record<string, string>>;
};

/**
 * Label of a rule id. A stored decision (`policyVersion` set) cites only rules of its version, so
 * that version wins even if an admin reused a format rule id; format notices pass `null`.
 */
export function ruleLabel(labels: RuleLabels, ruleId: string, policyVersion: number | null): string {
  const versioned = policyVersion === null ? undefined : labels.byVersion[policyVersion]?.[ruleId];
  return versioned ?? labels.format[ruleId] ?? ruleId;
}
