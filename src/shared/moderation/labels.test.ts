import { describe, expect, it } from "vitest";
import { ruleLabel, type RuleLabels } from "./labels";

const labels: RuleLabels = {
  format: { format_emoji: "絵文字" },
  byVersion: { 1: { off_purpose: "目的外（旧）" }, 2: { off_purpose: "目的外（新）" } },
};

describe("ruleLabel", () => {
  it("uses the version the decision was made under", () => {
    expect(ruleLabel(labels, "off_purpose", 1)).toBe("目的外（旧）");
    expect(ruleLabel(labels, "off_purpose", 2)).toBe("目的外（新）");
  });

  it("labels format rules without a version and falls back to the id", () => {
    expect(ruleLabel(labels, "format_emoji", null)).toBe("絵文字");
    expect(ruleLabel(labels, "unknown_rule", 1)).toBe("unknown_rule");
    expect(ruleLabel(labels, "off_purpose", 9)).toBe("off_purpose");
  });
});
