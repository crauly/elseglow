// The only way the builder merges: checks the gate on the current head and merges exactly that
// commit with `--match-head-commit`, so a push after the check cannot be merged unchecked.
// Never uses --admin, never deletes the branch. Exit 0 = merged, 1 = gate failed, nothing changed.
//
// Usage: node scripts/workflow/merge-pr.mjs <pr-url>
import { evaluateGate } from "./gate.mjs";
import { gh, loadPr } from "./github.mjs";

const url = process.argv[2];
const report = evaluateGate(await loadPr(url));
if (!report.pass) {
  process.stdout.write(`${JSON.stringify({ url, merged: false, ...report }, null, 2)}\n`);
  process.exit(1);
}
await gh(["pr", "merge", url, "--merge", "--match-head-commit", report.headSha]);
process.stdout.write(`${JSON.stringify({ url, merged: true, headSha: report.headSha })}\n`);
