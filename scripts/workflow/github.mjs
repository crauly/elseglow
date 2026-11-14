// Shared helpers for the Kiro workflow scripts. Read-only GitHub queries through the
// authenticated `gh` CLI. Never prints to stdout; callers own stdout.
import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);

export const CODEX_LOGIN = "chatgpt-codex-connector";
export const KIRO_REVIEW_MARKER = "<!-- kiro-review:v1";

export async function gh(args) {
  const { stdout } = await run("gh", args, { encoding: "utf8", maxBuffer: 16 * 1024 * 1024, windowsHide: true });
  return stdout;
}

export function parsePrUrl(url) {
  const match = /^https:\/\/github\.com\/([^/]+)\/([^/]+)\/pull\/(\d+)\/?$/.exec(url ?? "");
  if (!match) throw new Error(`Not a GitHub pull request URL: ${url}`);
  return { owner: match[1], repo: match[2], number: Number(match[3]), url };
}

/** Accepts `prUrl` directly or `prRefFile` (workspace JSON with a top-level `url`). */
export async function resolvePrUrl(config, workspacePath) {
  if (config.prUrl) return config.prUrl;
  if (config.prRefFile) {
    const file = JSON.parse(await readFile(resolve(workspacePath, config.prRefFile), "utf8"));
    return file.url;
  }
  throw new Error("config needs prUrl or prRefFile");
}

const PR_QUERY = `
query($owner: String!, $repo: String!, $number: Int!) {
  viewer { login }
  repository(owner: $owner, name: $repo) {
    pullRequest(number: $number) {
      state
      headRefOid
      changedFiles
      mergeable
      mergeStateStatus
      comments(last: 100) { nodes { author { login } authorAssociation body createdAt } }
      reviews(last: 100) { nodes { author { __typename login ... on User { databaseId } } state body submittedAt commit { oid } } }
      commits(last: 1) { nodes { commit { statusCheckRollup {
        contexts(first: 100) { nodes {
          __typename
          ... on CheckRun { name conclusion status detailsUrl }
          ... on StatusContext { context state targetUrl }
        } }
      } } } }
    }
  }
}`;

const THREADS_QUERY = `
query($owner: String!, $repo: String!, $number: Int!, $endCursor: String) {
  repository(owner: $owner, name: $repo) {
    pullRequest(number: $number) {
      reviewThreads(first: 100, after: $endCursor) {
        pageInfo { hasNextPage endCursor }
        nodes {
          id isResolved isOutdated path line
          comments(first: 1) { nodes { author { login } body url } }
        }
      }
    }
  }
}`;

/** Every review thread, following pagination, so no unresolved finding hides on a later page. */
async function loadAllReviewThreads(owner, repo, number) {
  const threads = [];
  let endCursor = null;
  for (let page = 0; page < 50; page += 1) {
    const args = ["api", "graphql", "-f", `query=${THREADS_QUERY}`, "-f", `owner=${owner}`, "-f", `repo=${repo}`, "-F", `number=${number}`];
    if (endCursor) args.push("-f", `endCursor=${endCursor}`);
    const connection = JSON.parse(await gh(args)).data.repository.pullRequest.reviewThreads;
    threads.push(...connection.nodes);
    if (!connection.pageInfo.hasNextPage) return threads;
    endCursor = connection.pageInfo.endCursor;
  }
  throw new Error("More than 5000 review threads; refusing to evaluate the PR.");
}

/** PR state plus every review thread: everything the watch and the merge gate need. */
export async function loadPr(url) {
  const { owner, repo, number } = parsePrUrl(url);
  const out = await gh([
    "api", "graphql",
    "-f", `query=${PR_QUERY}`,
    "-f", `owner=${owner}`, "-f", `repo=${repo}`, "-F", `number=${number}`,
  ]);
  const data = JSON.parse(out).data;
  const pr = data.repository.pullRequest;
  pr.reviewThreads = { nodes: await loadAllReviewThreads(owner, repo, number) };
  const contexts = pr.commits.nodes[0]?.commit.statusCheckRollup?.contexts.nodes ?? [];
  const failedChecks = contexts
    .filter((c) =>
      c.__typename === "CheckRun"
        ? ["FAILURE", "TIMED_OUT", "CANCELLED", "ACTION_REQUIRED", "STARTUP_FAILURE"].includes(c.conclusion)
        : ["FAILURE", "ERROR"].includes(c.state))
    .map((c) => ({ name: c.name ?? c.context, url: c.detailsUrl ?? c.targetUrl }));
  const passingChecks = contexts
    .filter((c) => (c.__typename === "CheckRun" ? c.status === "COMPLETED" && c.conclusion === "SUCCESS" : c.state === "SUCCESS"))
    .map((c) => c.name ?? c.context);
  const pendingChecks = contexts.filter((c) =>
    c.__typename === "CheckRun" ? c.status !== "COMPLETED" : ["PENDING", "EXPECTED"].includes(c.state)).length;
  return {
    url,
    state: pr.state,
    headSha: pr.headRefOid,
    mergeable: pr.mergeable,
    mergeStateStatus: pr.mergeStateStatus,
    codex: codexState(pr.comments.nodes),
    codexFindings: codexFindings(pr),
    kiroReview: kiroReviewFor(pr.comments.nodes, pr.headRefOid, data.viewer.login),
    viewerLogin: data.viewer.login,
    userApprovals: approvalsOnHead(pr.reviews.nodes, pr.headRefOid),
    failedChecks,
    pendingChecks,
    passingChecks,
    ...(await loadChangedFiles(owner, repo, number, pr.changedFiles)),
  };
}

/**
 * Every changed path of the PR, including the old path of a rename. GitHub lists at most 3000
 * files, so the list is marked incomplete when it is shorter than the PR's file count.
 */
async function loadChangedFiles(owner, repo, number, expectedCount) {
  const out = await gh([
    "api", `repos/${owner}/${repo}/pulls/${number}/files`, "--paginate",
    "--jq", ".[] | [.filename, (.previous_filename // \"\")] | @tsv",
  ]);
  const rows = out.split(/\r?\n/).filter(Boolean).map((line) => line.split("\t"));
  return {
    changedFiles: rows.flat().filter(Boolean),
    changedFilesComplete: rows.length >= expectedCount && rows.length < 3000,
  };
}

/** Codex keeps one summary comment with a machine-readable state marker; it is edited in place. */
function codexState(comments) {
  const summary = [...comments].reverse().find(
    (c) => c.author?.login === CODEX_LOGIN && c.body.includes("codex-review-state:v1"),
  );
  if (!summary) return { found: false };
  const match = /codex-review-state:v1 (\{.*?\}) -->/s.exec(summary.body);
  if (!match) return { found: true, parsed: false };
  const state = JSON.parse(match[1]);
  return {
    found: true,
    parsed: true,
    commitSha: state.code_review?.commit_sha ?? null,
    status: state.code_review?.status ?? null,
    hasUnresolvedFindings: state.code_review?.has_unresolved_findings ?? null,
  };
}

/**
 * Accounts whose latest deciding review (approve, request changes or dismissed; comments do not
 * decide) is an approval of exactly this head commit. A later request for changes or a dismissal
 * withdraws an approval, and an approval of an older commit does not carry over to a new push.
 */
export function approvalsOnHead(reviews, headSha) {
  const latest = new Map();
  const ordered = [...reviews].sort((a, b) => String(a.submittedAt ?? "").localeCompare(String(b.submittedAt ?? "")));
  for (const review of ordered) {
    const author = review.author?.login;
    if (author && ["APPROVED", "CHANGES_REQUESTED", "DISMISSED"].includes(review.state)) latest.set(author.toLowerCase(), review);
  }
  return [...latest.values()]
    .filter((review) => review.state === "APPROVED" && review.commit?.oid === headSha)
    .map((review) => ({ login: review.author.login, id: review.author.databaseId ?? null, type: review.author.__typename ?? null }));
}
const truncate = (text, max = 1500) => (text.length > max ? `${text.slice(0, max)}…` : text);

/**
 * Every unresolved Codex review thread (outdated ones too: a push does not answer a finding).
 * Codex review bodies on the head are context only (they include the receipt summary), never findings.
 */
function codexFindings(pr) {
  const threads = pr.reviewThreads.nodes
    .filter((t) => !t.isResolved && t.comments.nodes[0]?.author?.login === CODEX_LOGIN)
    .map((t) => ({
      threadId: t.id,
      path: t.path,
      line: t.line,
      outdated: t.isOutdated,
      url: t.comments.nodes[0].url,
      body: truncate(t.comments.nodes[0].body),
    }));
  const reviewBodies = pr.reviews.nodes
    .filter((r) => r.author?.login === CODEX_LOGIN && r.commit?.oid === pr.headRefOid && r.body.trim())
    .map((r) => ({ state: r.state, body: truncate(r.body) }));
  return { threads, reviewBodies };
}

/**
 * Kiro reviewer verdict for a specific head commit. Only comments by the authenticated gh
 * identity (the account the workflow runs as) whose body starts with the marker count, so a
 * marker posted by anyone else on this public repository is ignored.
 */
function kiroReviewFor(comments, headSha, viewerLogin) {
  const verdicts = comments
    .filter((c) => c.author?.login === viewerLogin)
    .map((c) => /^<!-- kiro-review:v1 sha=([0-9a-f]{40}) verdict=(APPROVED|CHANGES_REQUESTED) -->/.exec(c.body))
    .filter(Boolean)
    .filter((m) => m[1] === headSha)
    .map((m) => m[2]);
  return verdicts.at(-1) ?? null;
}
