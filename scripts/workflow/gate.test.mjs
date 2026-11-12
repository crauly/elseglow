import { describe, expect, it } from "vitest";
import { evaluateGate } from "./gate.mjs";
import { protectedChanges } from "./policy.mjs";

const HEAD = "a".repeat(40);
const ready = (changes = {}) => ({
  state: "OPEN",
  mergeable: "MERGEABLE",
  mergeStateStatus: "CLEAN",
  headSha: HEAD,
  kiroReview: "APPROVED",
  codex: { parsed: true, commitSha: HEAD, status: "completed" },
  codexFindings: { threads: [], reviewBodies: [] },
  failedChecks: [],
  pendingChecks: 0,
  passingChecks: ["validate"],
  changedFilesComplete: true,
  changedFiles: ["src/app/page.tsx", "tests/integration/x.test.ts"],
  ...changes,
});

describe("evaluateGate", () => {
  it("passes an ordinary PR that Kiro approved and Codex finished without findings", () => {
    expect(evaluateGate(ready())).toEqual({ headSha: HEAD, pass: true, failures: [], protectedFiles: [] });
  });

  it.each([
    ["closed", { state: "MERGED" }, /state is MERGED/],
    ["conflicting", { mergeable: "CONFLICTING" }, /mergeable is CONFLICTING/],
    ["not clean", { mergeStateStatus: "BLOCKED" }, /mergeStateStatus is BLOCKED/],
    ["no Kiro verdict for this head", { kiroReview: null }, /Kiro review on head is missing/],
    ["Kiro asked for changes", { kiroReview: "CHANGES_REQUESTED" }, /CHANGES_REQUESTED/],
    ["Codex reviewed an older commit", { codex: { parsed: true, commitSha: "b".repeat(40), status: "completed" } }, /Codex review not completed/],
    ["Codex still running", { codex: { parsed: true, commitSha: HEAD, status: "running" } }, /Codex review not completed/],
    ["no Codex review at all", { codex: { found: false } }, /Codex review not completed/],
    ["unresolved Codex thread", { codexFindings: { threads: [{ threadId: "t" }], reviewBodies: [] } }, /unresolved Codex thread/],
    ["failed check", { failedChecks: [{ name: "ci" }] }, /failed checks: ci/],
    ["pending check", { pendingChecks: 2 }, /2 pending check/],
    ["no CI result", { passingChecks: [] }, /required check "validate"/],
    ["only other checks passed", { passingChecks: ["lint"] }, /required check "validate"/],
    ["incomplete file list", { changedFilesComplete: false }, /incomplete/],
  ])("fails when %s", (_label, change, message) => {
    const report = evaluateGate(ready(change));
    expect(report.pass).toBe(false);
    expect(report.failures.join("\n")).toMatch(message);
  });

  it.each([
    "AGENTS.md",
    ".kiro/agents/elseglow-builder.md",
    ".kiro/workflows/elseglow-delivery.workflow.json",
    "scripts/workflow/merge-pr.mjs",
    "docs/Elseglow_設計正本.md",
    "kiroween_kiro_handoff_v1/asset-manifest.json",
    ".github/workflows/ci.yml",
    ".kiro/steering/workflow.md",
    ".kiro/steering/coding-standards.md",
    ".kiro/skills/auth-boundary-review/SKILL.md",
    ".kiro/hooks/x.json",
    ".kiro/settings/mcp.json",
    "vitest.config.mts",
    ".gitignore",
    "Agents.md",
    "src/AGENTS.md",
    "src/app/api/agents.md",
    ".KIRO/agents/elseglow-reviewer.md",
    "Scripts/Workflow/gate.mjs",
    "docs/Elseglow_設計正本.md".normalize("NFD"),
  ])("never passes a PR that touches %s", (path) => {
    const report = evaluateGate(ready({ changedFiles: ["src/a.ts", path] }));
    expect(report.pass).toBe(false);
    expect(report.protectedFiles).toEqual([path]);
    expect(report.failures.join("\n")).toMatch(/user must approve/);
  });
});

describe("protectedChanges", () => {
  it("ignores ordinary paths, including look-alikes", () => {
    expect(
      protectedChanges(["src/app/page.tsx", "docs/database.md", "my-AGENTS.md", "scripts/other.mjs", "docs/AGENTS-notes.md", "src/agents.ts", ".kiro/specs/step-c/tasks.md", "package.json"]),
    ).toEqual([]);
  });
});
