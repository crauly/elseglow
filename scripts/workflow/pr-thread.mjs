// Reply to and resolve one review thread, record the Kiro reviewer verdict, or request a Codex review.
// Bodies are read from files so no review text is ever spliced into a shell command.
//
//   node scripts/workflow/pr-thread.mjs reply   <threadId> <body-file>
//   node scripts/workflow/pr-thread.mjs resolve <threadId>
//   node scripts/workflow/pr-thread.mjs kiro-verdict <pr-url> <reviewed-sha> <report-file>
//   node scripts/workflow/pr-thread.mjs codex-review <pr-url>
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { gh, loadPr, parsePrUrl, KIRO_REVIEW_MARKER } from "./github.mjs";

const run = promisify(execFile);
const [command, ...args] = process.argv.slice(2);

function fail(message) {
  process.stderr.write(`${message}\n`);
  process.exit(1);
}

async function graphql(query, variables) {
  const fields = Object.entries(variables).flatMap(([key, value]) => ["-f", `${key}=${value}`]);
  return gh(["api", "graphql", "-f", `query=${query}`, ...fields]);
}

async function commentFromFile(url, body) {
  const dir = await mkdtemp(join(tmpdir(), "kiro-comment-"));
  const file = join(dir, "body.md");
  try {
    await writeFile(file, body, "utf8");
    await gh(["pr", "comment", url, "--body-file", file]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

if (command === "reply") {
  const [threadId, bodyFile] = args;
  const body = await readFile(bodyFile, "utf8");
  if (body.includes(KIRO_REVIEW_MARKER)) fail("A thread reply must not contain the Kiro verdict marker.");
  await graphql(
    "mutation($threadId: ID!, $body: String!) { addPullRequestReviewThreadReply(input: {pullRequestReviewThreadId: $threadId, body: $body}) { comment { url } } }",
    { threadId, body },
  );
} else if (command === "resolve") {
  const [threadId] = args;
  await graphql("mutation($threadId: ID!) { resolveReviewThread(input: {threadId: $threadId}) { thread { isResolved } } }", {
    threadId,
  });
} else if (command === "kiro-verdict") {
  // The verdict is taken from the reviewer's report, never from an argument, and it is
  // recorded only for the exact commit the reviewer was given, which must still be the head.
  const [url, reviewedSha, reportFile] = args;
  parsePrUrl(url);
  if (!/^[0-9a-f]{40}$/.test(reviewedSha ?? "")) fail("reviewed-sha must be a full commit SHA.");
  const report = (await readFile(reportFile, "utf8")).trim();
  const lastLine = report.split(/\r?\n/).at(-1)?.trim();
  const match = /^VERDICT: (APPROVED|CHANGES_REQUESTED)$/.exec(lastLine ?? "");
  if (!match) fail("The report's last line must be the reviewer's VERDICT line.");
  const verdict = match[1];
  const { stdout } = await run("git", ["rev-parse", "HEAD"], { encoding: "utf8", windowsHide: true });
  const localHead = stdout.trim();
  const { headSha } = await loadPr(url);
  if (reviewedSha !== localHead || reviewedSha !== headSha) {
    fail(`Reviewed ${reviewedSha} but local HEAD is ${localHead} and PR head is ${headSha}. Review the new head first.`);
  }
  const body = `${KIRO_REVIEW_MARKER} sha=${headSha} verdict=${verdict} -->\n**Kiro independent review** (\`elseglow-reviewer\`, read-only) on \`${headSha.slice(0, 7)}\`: **${verdict}**\n\n<details><summary>Report</summary>\n\n${report}\n\n</details>\n`;
  await commentFromFile(url, body);
} else if (command === "codex-review") {
  const [url] = args;
  parsePrUrl(url);
  await commentFromFile(url, "@codex review");
} else {
  process.stderr.write(
    "usage: reply <threadId> <body-file> | resolve <threadId> | kiro-verdict <pr-url> <reviewed-sha> <report-file> | codex-review <pr-url>\n",
  );
  process.exit(2);
}
