// The only way the builder merges. The gate and the approval-path policy are loaded from
// origin/main, not from the checked-out PR branch, so a PR cannot change the rules that judge it.
// Refuses when the local workflow scripts differ from origin/main. Checks the gate on the PR's
// current head and merges exactly that commit (--match-head-commit). Never --admin, never
// deletes the branch. Exit 0 = merged, 1 = refused, nothing changed.
//
// Usage: node scripts/workflow/merge-pr.mjs <pr-url>
import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";

const run = promisify(execFile);
const git = async (...args) => (await run("git", args, { encoding: "utf8", windowsHide: true, maxBuffer: 8 * 1024 * 1024 })).stdout;
const refuse = (reason) => {
  process.stdout.write(`${JSON.stringify({ url, merged: false, refused: reason }, null, 2)}\n`);
  process.exit(1);
};

const url = process.argv[2];
await git("fetch", "--quiet", "origin", "main");
if ((await git("status", "--porcelain", "--", "scripts/workflow")).trim() || (await git("diff", "--name-only", "origin/main", "--", "scripts/workflow")).trim()) {
  refuse("scripts/workflow differs from origin/main; such changes go through a PR the user approves");
}

// Load the rules as they are on origin/main.
const dir = await mkdtemp(join(tmpdir(), "elseglow-gate-"));
let evaluateGate, loadPr, gh;
try {
  for (const name of ["gate.mjs", "policy.mjs", "github.mjs"]) {
    await writeFile(join(dir, name), await git("show", `origin/main:scripts/workflow/${name}`), "utf8");
  }
  ({ evaluateGate } = await import(pathToFileURL(join(dir, "gate.mjs")).href));
  ({ loadPr, gh } = await import(pathToFileURL(join(dir, "github.mjs")).href));
} catch {
  await rm(dir, { recursive: true, force: true });
  refuse("the merge rules could not be loaded from origin/main");
}
await rm(dir, { recursive: true, force: true });

const report = evaluateGate(await loadPr(url));
if (!report.pass) {
  process.stdout.write(`${JSON.stringify({ url, merged: false, ...report }, null, 2)}\n`);
  process.exit(1);
}
await gh(["pr", "merge", url, "--merge", "--match-head-commit", report.headSha]);
process.stdout.write(`${JSON.stringify({ url, merged: true, headSha: report.headSha })}\n`);
