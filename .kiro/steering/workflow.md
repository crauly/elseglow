---
inclusion: always
---
# Elseglow: workflow

Extends section 2 and 5 of `AGENTS.md`. Where they differ, `AGENTS.md` wins.

## Current state (2026-11-12)

- `D:\app\elseglow` is a Git repository. Remote `origin` is `https://github.com/crauly/elseglow` (public); `origin/main` is the integration base. "Synchronize with the base" means `git fetch origin` and branching from an up-to-date `origin/main`. Update local `main` only by fast-forward (`git merge --ff-only origin/main`).
- The design source is `docs/Elseglow_設計正本.md`; assets are in `kiroween_kiro_handoff_v1/`. No external design sources are used.
- Do not commit private links (Google Docs, Google Drive, Notion) to this public repository.
- `/.kiro` must stay committed (hackathon rule). An OSI license is still to be chosen by the user. `.gitignore` excludes `*Zone.Identifier`, `.env*` (except `.env.example`), `node_modules` and build output.

## Branches

- `main` is integration only. Never implement on it, never push to it directly.
- Before creating a branch: `git status` must be clean and the base must be synchronized with its remote. If the tree is dirty, stop and report. Do not stash, discard or commit someone else's changes to make it clean.
- One branch per independent unit of work. Naming convention: `feat/<area>-<topic>`, `fix/<area>-<topic>`, `chore/<topic>` (for example `feat/auth-challenge`). Steps A–F of the Implementation Plan are a dependency order, not a requirement for six branches or six PRs.
- No force-push, rebase of shared branches, or branch deletion without explicit authorization. Merging follows the merge policy in `AGENTS.md` and "Delivery cycle" below.

## Commits

- Small, buildable commits with an imperative message describing the behavior change.
- Never commit secrets, keys, session tokens, backup files or `.env` files with values.

## Pull requests

PR description contains:

1. What changed and why, linked to the design section (heading in `docs/Elseglow_設計正本.md`) and the acceptance criteria (AC01–AC13, ja/en) it serves.
2. Boundaries touched: auth, admin, state transitions, public response, DB permissions, external API.
3. Tests added or run, with the actual command and result. Write "not run" if not run.
4. Open questions and any deviation from the design. Deviations need user approval before merge.

## Review

- `elseglow-builder` implements and validates. `elseglow-reviewer` reviews independently and cannot modify files or run commands.
- The reviewer uses these skills when the change touches the matching area:
  - `auth-boundary-review`: authentication, sessions, keys, backup/restore, authorization, admin, DB grants, public response shape.
  - `moderation-state-review`: post states, AI review, leases, retries, appeals, admin decisions, deletion, translation invalidation.
  - `acceptance-review`: before proposing a PR for integration, and at the end of each Implementation Plan step.
- Findings are fixed by the builder, then re-reviewed only for the changed parts.
- Reviewer approval alone never merges. Merging requires the gate in "Delivery cycle"; the user approves only PRs that touch the approval path.

## Delivery cycle (`.kiro/workflows/elseglow-delivery.workflow.json`)

Per Implementation Plan step, in order A→F: spec (`.kiro/specs/step-<x>/tasks.md`) → implement task by task → Kiro independent review (`elseglow-reviewer`) → PR titled `Step <X>: …` → Codex Code Review → fixes with delta re-review → merge gate → merge → next step.

- **Progress source of truth:** GitHub. A step is done when its `Step <X>:` PR is merged into `main`. An open PR is continued, never duplicated.
- **Kiro verdict on the PR:** recorded only by `scripts/workflow/pr-thread.mjs kiro-verdict <url> <reviewed-sha> <report>`, which takes the verdict from the reviewer's last line and refuses unless the reviewed commit is both local HEAD and PR head. The comment starts with `<!-- kiro-review:v1 sha=<head> verdict=… -->`; the merge gate counts it only when posted by the workflow's own `gh` identity and only for that head.
- **Codex:** connected through the ChatGPT Codex GitHub app (`chatgpt-codex-connector`). It reviews when a PR is opened and when someone comments `@codex review`; the builder requests it (`pr-thread.mjs codex-review`) once per pushed fix round, after the Kiro delta review approves, never for a head Codex already reviewed. Codex keeps one summary comment whose `codex-review-state:v1` marker names the reviewed commit; findings arrive as review threads.
- **Waiting costs no model turns:** `scripts/workflow/codex-watch.mjs` is a `command` watch that polls every 60 s and wakes the responder only when Codex finished on the current head, a check failed, the PR conflicts, or it closed. Idle timeout: 60 minutes, then the user decides.
- **Loop limits:** steps 7, tasks per step 12, Kiro review 4, Codex rounds 4, delta review 2; every cap pauses for the user. A finding that returns after a fix, one that would change product behavior, or a round with only declined findings pauses for the user instead of another round.
- **Pushes:** only `scripts/workflow/push-branch.mjs` (current `feat/`, `fix/` or `chore/` branch, same name on origin, no force). Builder rules deny pushes naming `main`, `+` refspecs, force, delete and mirror; other pushes ask.
- **Permissions:** Kiro checks every tool call against the session's policy (user and workspace `permissions.yaml`, outside the repository and not writable by agents) and, for a sub-agent or workflow step, also against that agent's rules; deny > ask > allow, and a call no rule settles goes to the "Approve for me" classifier or a prompt, which stops an unattended loop. The cycle therefore uses one shell rule set in two places: `.kiro/agents/elseglow-builder.md` and the session template `scripts/workflow/permissions.workspace.yaml`, which the user installs once as the workspace `permissions.yaml`. It allows the recipe's commands in their exact forms (the workflow entry points, `gh pr create --base main`, `gh pr view|list|diff`, the two merges with `origin/main` (`--ff-only` and `--no-edit`, so no editor opens), review diffs via `git diff --output=.kiro/workflow-output/...`, named local git commands and the project's npm scripts), excludes redirects, command substitution and flags that force, discard work, skip hooks or amend, and denies the Human Gates (pushes to `main`, force, delete, plain `gh pr merge`, `gh pr review`, `gh repo`, other `--repo`, publishing, deployment, Supabase). `scripts/workflow/permissions.test.mjs` keeps both copies identical and consistent with the recipe. Run each command as its own shell call in the recipe's form, never chained, piped or redirected; pass the PR description with `--body-file`; when the recipe is followed by hand, the watch runs as `node scripts/workflow/codex-watch.mjs --input .kiro/workflow-output/watch-input.json`. If a routine command is still blocked, the session policy is missing: stop and point the user to the template instead of retrying. These rules guard against wrong commands; they are not a sandbox, because npm scripts and tests run code from the branch. Branch protection on `main` (below) is the stop that does not depend on the agent.
- **CI:** `.github/workflows/ci.yml` (job `validate`: typecheck, lint, unit, integration against PostgreSQL 17, build) runs on every PR push; the merge gate requires it to pass on the head. Each round makes one commit and one push; the builder never reruns checks it did not fix. The repository is private, so runs use the account's free Actions minutes; no billing is configured.
- **Merge policy:** `scripts/workflow/merge-pr.mjs <url>` is the only way the builder merges. It loads `gate.mjs` and `policy.mjs` from `origin/main` (and refuses if the local `scripts/workflow` differs), evaluates them for the current head (open, mergeable and CLEAN; Kiro APPROVED recorded for the head; Codex completed on the head; no unresolved Codex thread including outdated ones; CI `validate` passed; no failed or pending checks; complete changed-file list) and then runs `gh pr merge --merge --match-head-commit <head>`. The user pre-authorized this for regular development PRs (`AGENTS.md`). The gate refuses a PR that touches the approval path listed in `scripts/workflow/policy.mjs` unless an account in `APPROVERS` has approved its current head in a GitHub review, and the workflow's `gh` account is not itself an approver (`AGENTS.md` merge policy). Without both conditions, approval-path PRs wait for the user. When the gate fails, nothing is merged and the loop pauses or continues fixing as in the recipe. No branch deletion.
- **Recommended (repository setting, user action):** branch protection on `main` that blocks direct and force pushes. Agent rules are a second layer, not a replacement.
- **Approval-path merges (user setup, external account change).** The gate merges an approval-path PR only when it has an approving review on its head from an `APPROVERS` account, and the workflow's `gh` account is not an approver. The user completes this setup before relying on it:
  1. Create a separate GitHub account for the agent. Add it to the repository as a collaborator with write access, not as an owner or admin. Give it a fine-grained token for this repository only, with Contents and Pull requests set to read and write.
  2. Remove every approver credential from this machine:
     - `gh auth logout --user <approver>`, so the bot is the only `gh` account;
     - replace the github.com entry in Git Credential Manager with the bot's;
     - leave no approver token, SSH key, `GH_TOKEN` or `GITHUB_TOKEN` in the environment or in `~/.config/gh/hosts.yml`.
  3. Approve from a browser or a device signed in as the approver, using GitHub's **Approve** review on the PR's current head.
  4. Enable branch protection on `main`: one approving review for approval-path changes where GitHub allows it, stale approvals dismissed on push, and the `validate` check required. These hold on GitHub's side whatever the agent does.
  5. After the switch, Kiro verdict comments must be posted by the bot account, so verdicts recorded earlier must be recorded again. PRs opened under the approver account cannot be approved by that account, so the bot reopens them from the same branch.

  The shell rules also deny `gh auth*`, `git credential*` and `cmdkey*`. These are a guardrail only.
- **Run artifacts** live in `.kiro/workflow-output/` (gitignored); the step's spec, evidence summary and PR comments are the durable record.

## Tests: necessary and sufficient

- Test what the change affects. Pick the cheapest level that proves the behavior (see `coding-standards.md`).
- Always cover, when touched: challenge reuse and expiry, cross-account access, admin API access by non-admins, `request_key` idempotency, stale AI result after delete/unpublish/admin decision/revision, invalid AI output, public response fields, thank-you limit under concurrency, translation fallback and post-deletion invisibility.
- Run the affected tests while developing and the full relevant suite once before the PR. Do not rerun a passing suite without a code change or another reason.
- Tests never call paid external APIs. Use test doubles for AI and translation until the user approves a provider and budget.
- Never claim a test passed without its output.

## Evidence

Record actual Kiro usage (spec, steering, skills, agents, hooks, MCP) and verification results in `docs/kiro-harness-evidence.md`: date, what was used, what it produced, how it was verified. Do not list features that were not used.

## Stop and ask

- Before deployment, billing, external account changes, production API connection, submission, merging an approval-path PR, destructive operations.
- When a source conflict or a design gap blocks correct implementation. Describe the conflict, cite both sources, propose options.
