// Reports the merge conditions for a PR without merging. Exits 0 only when all hold.
//
// Usage: node scripts/workflow/merge-gate.mjs <pr-url>
// Conditions are in gate.mjs; the policy is in .kiro/steering/delivery-cycle.md "Merge policy".
import { evaluateGate } from "./gate.mjs";
import { loadPr } from "./github.mjs";

const url = process.argv[2];
const report = evaluateGate(await loadPr(url));
process.stdout.write(`${JSON.stringify({ url, ...report }, null, 2)}\n`);
process.exit(report.pass ? 0 : 1);
