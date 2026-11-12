// Pre-merge gate for the Kiro workflow. Exits 0 only when every condition holds for the
// PR's current head commit; prints a JSON report either way. It does not merge.
//
// Usage: node scripts/workflow/merge-gate.mjs <pr-url>
// On success, merge with `gh pr merge <url> --merge --match-head-commit <headSha>` using the
// headSha printed here, so a push after the gate cannot be merged unchecked.
//
// Conditions (workflow.md "Review", AGENTS.md §2/§4):
//   - PR is open, mergeable and GitHub reports a CLEAN merge state
//   - Kiro reviewer verdict APPROVED is recorded on the PR for this head
//   - Codex Code Review completed on this head with no unresolved Codex threads
//   - no failed and no pending checks
import { loadPr } from "./github.mjs";

const url = process.argv[2];
const pr = await loadPr(url);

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

process.stdout.write(`${JSON.stringify({ url, headSha: pr.headSha, pass: failures.length === 0, failures }, null, 2)}\n`);
process.exit(failures.length === 0 ? 0 : 1);
