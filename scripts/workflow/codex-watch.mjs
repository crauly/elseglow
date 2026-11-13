// Kiro workflow `command` watch handler: waits for Codex Code Review on the PR's current head
// without spending model turns. Protocol: https://kiro.dev/docs/workflows/authoring.md
//
// stdin:  { cursor, config: { prUrl | prRefFile, ... }, workspacePath }
// stdout: exactly one JSON result { outcome, cursor, payload? }
//
// new-activity when, for the current head commit (each (head, result) pair reported once):
//   - Codex finished with outstanding findings (unresolved Codex threads; the marker's
//     has_unresolved_findings is not used: Codex does not clear it when threads are resolved)
//   - Codex finished clean and no check is pending (so a clean result waits for CI to settle)
//   - a CI check failed
//   - the PR conflicts with its base
// terminal-state when the PR is merged or closed, when the run has nothing to watch
// (config.currentFile says done), or when the PR reference file is missing. Otherwise idle.
// Transient gh/network errors exit non-zero, which Kiro treats as an idle poll.
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { loadPr, resolvePrUrl } from "./github.mjs";

/**
 * The workflow engine passes the request on stdin. When the recipe is followed by hand,
 * `--input <file>` reads the same JSON from a file, so the call needs no pipe (permission rules
 * match each piped sub-command separately).
 */
async function readStdin() {
  if (process.argv[2] === "--input" && process.argv[3]) return JSON.parse(await readFile(process.argv[3], "utf8"));
  let input = "";
  for await (const chunk of process.stdin) input += chunk;
  return JSON.parse(input);
}

function emit(result) {
  process.stdout.write(`${JSON.stringify(result)}\n`);
}

let request;
try {
  request = await readStdin();
} catch {
  process.stderr.write("Invalid watch input\n");
  process.exit(2);
}

const cursor = request.cursor ?? {};
const config = request.config ?? {};
const workspacePath = request.workspacePath ?? process.cwd();

/** null only when the file does not exist; any other read or parse error is a transient (idle) poll. */
async function readJson(path) {
  let text;
  try {
    text = await readFile(resolve(workspacePath, path), "utf8");
  } catch (error) {
    if (error?.code === "ENOENT") return null;
    process.stderr.write(`Cannot read ${path}: ${error?.code ?? error}\n`);
    process.exit(1);
  }
  try {
    return JSON.parse(text);
  } catch {
    process.stderr.write(`${path} is not valid JSON yet\n`);
    process.exit(1);
  }
}

// End at once instead of polling for an hour when there is no PR to wait for.
if (config.currentFile && (await readJson(config.currentFile))?.done === true) {
  emit({ outcome: "terminal-state", cursor, payload: JSON.stringify({ event: "skipped" }) });
  process.exit(0);
}
if (config.prRefFile && !(await readJson(config.prRefFile))?.url) {
  emit({ outcome: "terminal-state", cursor, payload: JSON.stringify({ event: "no-pr", prRefFile: config.prRefFile }) });
  process.exit(0);
}

let pr;
try {
  const url = await resolvePrUrl(config, workspacePath);
  pr = await loadPr(url);
} catch (error) {
  process.stderr.write(`Poll failed: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
}

const summary = {
  url: pr.url,
  state: pr.state,
  headSha: pr.headSha,
  mergeable: pr.mergeable,
  mergeStateStatus: pr.mergeStateStatus,
  codex: pr.codex,
  codexFindings: pr.codexFindings,
  kiroReviewOnHead: pr.kiroReview,
  failedChecks: pr.failedChecks,
  pendingChecks: pr.pendingChecks,
};

if (pr.state !== "OPEN") {
  emit({ outcome: "terminal-state", cursor, payload: JSON.stringify({ event: "pr-closed", ...summary }) });
  process.exit(0);
}

const events = [];
const next = { ...cursor };

const codexDoneOnHead =
  pr.codex.parsed && pr.codex.commitSha === pr.headSha && pr.codex.status === "completed";
// Report each (head, result) pair once, so findings that the user resolves on the same head
// (declined-findings path) still wake the responder with codex-clean.
const outstanding = pr.codexFindings.threads.length > 0;
const result = outstanding ? "findings" : "clean";
const alreadyReported = cursor.codexReportedHead === pr.headSha && cursor.codexReportedResult === result;
if (codexDoneOnHead && !alreadyReported && (outstanding || pr.pendingChecks === 0)) {
  events.push(outstanding ? "codex-findings" : "codex-clean");
  next.codexReportedHead = pr.headSha;
  next.codexReportedResult = result;
}
if (pr.failedChecks.length && cursor.checksReportedHead !== pr.headSha) {
  events.push("checks-failed");
  next.checksReportedHead = pr.headSha;
}
if (pr.mergeable === "CONFLICTING" && cursor.conflictReportedHead !== pr.headSha) {
  events.push("merge-conflict");
  next.conflictReportedHead = pr.headSha;
}

if (events.length) {
  emit({ outcome: "new-activity", cursor: next, payload: JSON.stringify({ events, ...summary }), targetId: pr.url });
} else {
  emit({ outcome: "idle", cursor: next });
}
