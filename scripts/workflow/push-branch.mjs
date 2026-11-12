// The only way the builder pushes in the delivery workflow: the current branch, to the same
// name on origin, without force. Refuses main and any branch outside feat/, fix/, chore/.
//
//   node scripts/workflow/push-branch.mjs
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);
const git = async (...args) => (await run("git", args, { encoding: "utf8", windowsHide: true })).stdout.trim();

const branch = await git("symbolic-ref", "--short", "HEAD");
if (!/^(feat|fix|chore)\/[a-z0-9][a-z0-9._-]*$/.test(branch)) {
  process.stderr.write(`Refusing to push branch "${branch}": only feat/, fix/ or chore/ branches are pushed.\n`);
  process.exit(1);
}
const { stdout, stderr } = await run("git", ["push", "--no-force", "-u", "origin", `HEAD:refs/heads/${branch}`], {
  encoding: "utf8",
  windowsHide: true,
});
process.stderr.write(stderr);
process.stdout.write(stdout);
process.stdout.write(`${JSON.stringify({ pushed: branch, head: await git("rev-parse", "HEAD") })}\n`);
