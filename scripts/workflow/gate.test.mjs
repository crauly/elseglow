import { describe, expect, it } from "vitest";
import { evaluateGate } from "./gate.mjs";
import { approvalsOnHead } from "./github.mjs";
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

describe("approval-path PRs and the user's approving review", () => {
  const approvalPath = { changedFiles: ["docs/Elseglow_設計正本.md"] };

  it("passes when an approver approved the head and a different account merges", () => {
    const report = evaluateGate(ready({ ...approvalPath, viewerLogin: "elseglow-bot", userApprovals: ["crauly"] }));
    expect(report).toEqual({ headSha: HEAD, pass: true, failures: [], protectedFiles: ["docs/Elseglow_設計正本.md"] });
  });

  it("matches the approver login case-insensitively", () => {
    expect(evaluateGate(ready({ ...approvalPath, viewerLogin: "elseglow-bot", userApprovals: ["Crauly"] })).pass).toBe(true);
  });

  it.each([
    ["nobody approved", { viewerLogin: "elseglow-bot", userApprovals: [] }, /approving review on the head/],
    ["only a non-approver approved", { viewerLogin: "elseglow-bot", userApprovals: ["someone-else"] }, /approving review on the head/],
    ["the merging account approved itself", { viewerLogin: "elseglow-bot", userApprovals: ["elseglow-bot"] }, /approving review on the head/],
    ["the merging account is the approver", { viewerLogin: "crauly", userApprovals: ["crauly"] }, /approval and merge are not separated/],
    ["the merging account is the approver in another case", { viewerLogin: "CRAULY", userApprovals: ["crauly"] }, /approval and merge are not separated/],
    ["approvals are unknown", { viewerLogin: "elseglow-bot" }, /approving review on the head/],
  ])("fails when %s", (_label, change, message) => {
    const report = evaluateGate(ready({ ...approvalPath, ...change }));
    expect(report.pass).toBe(false);
    expect(report.failures.join("\n")).toMatch(/user must approve/);
    expect(report.failures.join("\n")).toMatch(message);
  });

  it("still applies every other condition to an approved approval-path PR", () => {
    const report = evaluateGate(ready({ ...approvalPath, viewerLogin: "elseglow-bot", userApprovals: ["crauly"], kiroReview: null }));
    expect(report.pass).toBe(false);
    expect(report.failures.join("\n")).toMatch(/Kiro review on head is missing/);
  });
});

describe("approvalsOnHead", () => {
  const review = (login, state, oid = HEAD) => ({ author: { login }, state, commit: { oid } });

  it("counts an approval of the head", () => {
    expect(approvalsOnHead([review("crauly", "APPROVED")], HEAD)).toEqual(["crauly"]);
  });

  it("ignores an approval of an older commit", () => {
    expect(approvalsOnHead([review("crauly", "APPROVED", "b".repeat(40))], HEAD)).toEqual([]);
  });

  it("withdraws an approval after a later request for changes or a dismissal", () => {
    expect(approvalsOnHead([review("crauly", "APPROVED"), review("crauly", "CHANGES_REQUESTED")], HEAD)).toEqual([]);
    expect(approvalsOnHead([review("crauly", "APPROVED"), review("crauly", "DISMISSED")], HEAD)).toEqual([]);
  });

  it("keeps an approval when only comments follow it", () => {
    expect(approvalsOnHead([review("crauly", "APPROVED"), review("crauly", "COMMENTED")], HEAD)).toEqual(["crauly"]);
  });

  it("ignores reviews without an author", () => {
    expect(approvalsOnHead([{ author: null, state: "APPROVED", commit: { oid: HEAD } }], HEAD)).toEqual([]);
  });
});

describe("protectedChanges", () => {
  it("ignores ordinary paths, including look-alikes", () => {
    expect(
      protectedChanges(["src/app/page.tsx", "docs/database.md", "my-AGENTS.md", "scripts/other.mjs", "docs/AGENTS-notes.md", "src/agents.ts", ".kiro/specs/step-c/tasks.md", "package.json"]),
    ).toEqual([]);
  });
});
