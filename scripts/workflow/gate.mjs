// The merge conditions, as a pure function of the PR data that github.mjs loads.
// Used by merge-gate.mjs (report only) and merge-pr.mjs (report, then merge).
import { protectedChanges } from "./policy.mjs";

export function evaluateGate(pr) {
  const failures = [];
  if (pr.state !== "OPEN") failures.push(`state is ${pr.state}`);
  if (pr.mergeable !== "MERGEABLE") failures.push(`mergeable is ${pr.mergeable}`);
  if (pr.mergeStateStatus !== "CLEAN") failures.push(`mergeStateStatus is ${pr.mergeStateStatus}`);
  if (pr.kiroReview !== "APPROVED") failures.push(`Kiro review on head is ${pr.kiroReview ?? "missing"}`);
  if (!(pr.codex.parsed && pr.codex.commitSha === pr.headSha && pr.codex.status === "completed")) {
    failures.push(`Codex review not completed on head (seen: ${pr.codex.commitSha ?? "none"} ${pr.codex.status ?? ""})`);
  }
  if (pr.codexFindings.threads.length) {
    failures.push(`${pr.codexFindings.threads.length} unresolved Codex thread(s) (outdated threads count too)`);
  }
  if (pr.failedChecks.length) failures.push(`failed checks: ${pr.failedChecks.map((c) => c.name).join(", ")}`);
  if (pr.pendingChecks) failures.push(`${pr.pendingChecks} pending check(s)`);
  const protectedFiles = protectedChanges(pr.changedFiles);
  if (protectedFiles.length) {
    failures.push(`touches approval-path files, so the user must approve the merge: ${protectedFiles.join(", ")}`);
  }
  return { headSha: pr.headSha, pass: failures.length === 0, failures, protectedFiles };
}
