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
- No force-push, rebase of shared branches, or branch deletion without explicit authorization. Merging follows the merge policy in `AGENTS.md` and `delivery-cycle.md`.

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
- Reviewer approval alone never merges. Merging requires the merge gate (`delivery-cycle.md`); the user approves only PRs that touch the approval path.
- `elseglow-reviewer` is read-only: it returns its report as its final answer and cannot write a report file. Ask it to end with `VERDICT: APPROVED` or `VERDICT: CHANGES_REQUESTED`, the line `pr-thread.mjs kiro-verdict` requires.

## Delivery cycle and choosing a workflow

The full PR cycle (pushes, PRs, Kiro verdicts, Codex, CI, merge gate, permission rules, approval-path merges) is in `.kiro/steering/delivery-cycle.md`. It is not always loaded: Kiro includes it when a request matches its description (PRs, pushes, reviews, merges, blocked workflow commands), and an agent's `resources` glob does not preload it. Read it before pushing, opening, reviewing or merging a PR, or when a workflow command is blocked; `elseglow-builder` and `elseglow-reviewer` are told to read it before PR or review work.

Start the smallest form that fits the work, and start a workflow only when the session's workflow launch setting allows it:

| Work | Form |
|---|---|
| Implementation Plan step A–F (the recipe picks the step from merged `Step <X>:` PRs) | `.kiro/workflows/elseglow-delivery.workflow.json` |
| Other feature or fix across several files | by hand in the session following `delivery-cycle.md`, review by `agent://elseglow-reviewer` |
| Read-only investigation or diagnosis | `bundled://investigate` |
| Independent review of a finished change | `agent://elseglow-reviewer` with the diff path and the review scope |
| Small fix, docs or harness change | by hand in the session, following `delivery-cycle.md` (review by `elseglow-reviewer`, PR, Codex, merge gate) |

Workflows never change Human Gates or permissions: the same agent rules, session `permissions.yaml` and merge gate apply.

## Memory and compaction

- Kiro Memory holds reusable findings (environment pitfalls, failed approaches, verified commands). Check it before investigating something that may have been solved before, and add a finding when it would take real work to rediscover. Never store secrets, credentials or copies of steering, skills or design text. Memory is a hint, not a source of truth: the design SSOT, steering, code and GitHub win.
- `.kiro/hooks/compaction-context.json` runs `scripts/workflow/compaction-context.mjs` before and after context compaction. It adds local git facts and repeats that a remembered or recorded approval is never permission. After compaction, recover state from the summary, git, `gh` and Memory, and re-read only what the next step needs.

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
