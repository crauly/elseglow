// The merge conditions, as a pure function of the PR data that github.mjs loads.
// Used by merge-gate.mjs (report only) and merge-pr.mjs (report, then merge).
import { APPROVERS, protectedChanges } from "./policy.mjs";

const login = (value) => String(value ?? "").toLowerCase();
const approverLogins = new Set(APPROVERS.map((approver) => login(approver.login)));
const approverIds = new Set(APPROVERS.map((approver) => approver.id));
/** An approver is a user account matched by its numeric id (stable across renames) and login. */
const isApprover = (author) =>
  author?.type === "User" && approverIds.has(author.id) && approverLogins.has(login(author.login));

/** The CI job that must pass on the head (.github/workflows/ci.yml). */
export const REQUIRED_CHECK = "validate";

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
  if (!pr.passingChecks.includes(REQUIRED_CHECK)) {
    failures.push(`required check "${REQUIRED_CHECK}" has not passed on the head`);
  }
  if (!pr.changedFilesComplete) failures.push("the list of changed files is incomplete; refusing to judge the approval path");
  const protectedFiles = protectedChanges(pr.changedFiles);
  if (protectedFiles.length) {
    // The Human Gate: an approver's approving review on this exact head, given from an account
    // other than the one that merges. Without that separation the user merges.
    const files = protectedFiles.join(", ");
    if (!login(pr.viewerLogin)) {
      failures.push(`touches approval-path files, so the user must approve the merge; the merging account is unknown: ${files}`);
    } else if (approverLogins.has(login(pr.viewerLogin))) {
      failures.push(`touches approval-path files, so the user must approve the merge; the merging account ${pr.viewerLogin} is an approver, so approval and merge are not separated: ${files}`);
    } else if (!(pr.userApprovals ?? []).some(isApprover)) {
      failures.push(`touches approval-path files, so the user must approve the merge with an approving review on the head: ${files}`);
    }
  }
  return { headSha: pr.headSha, pass: failures.length === 0, failures, protectedFiles };
}
