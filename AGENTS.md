# Elseglow — Agent Instructions

## 1. Project and Source of Truth

Elseglow is a mobile-first web application for discovering anonymous, uplifting messages.

- Follow the latest approved PRD, ADRs, architecture, and technical design in `docs/Elseglow_設計正本.md` (Part 1: START HERE v2.0 entry point; Part 2: PRD, ADR, Architecture, Technical Design and Implementation Plan log).
- Approved images, UI references and the asset manifest are in `kiroween_kiro_handoff_v1/`.
- All design sources are in this repository. Do not depend on Notion, Google Drive or Google Docs.
- Use `.kiro/steering/` for project conventions and `.kiro/specs/` for implementation specifications.
- Inspect existing code and documentation before making changes.
- Do not invent requirements, redesign approved decisions, or create competing sources of truth.
- When sources conflict, identify the conflict and follow the latest approved decision.

## 2. Git and Branch Safety

- Never implement or modify application code directly on `main`.
- Before creating a development branch, verify the working tree is clean and synchronize with the intended base branch.
- Do not silently discard, stash, overwrite, or commit existing uncommitted changes to make the tree clean.
- Create a dedicated development branch from the appropriate verified base.
- Multiple development branches are permitted when work can be safely separated. Avoid unnecessary branching.
- Use pull requests for integration into `main`. Never push directly to `main`.
- Force-push and branch deletion need explicit authorization. Merging follows the standing merge policy below.
- Review relevant changes before proposing integration.

## 3. Engineering Principles

- Keep implementations simple, maintainable, and consistent with existing architecture.
- Preserve TypeScript type safety and explicit responsibility boundaries.
- Use a single authoritative source for each business fact and state.
- Separate input validation, business rules, persistence, and presentation responsibilities.
- Avoid unnecessary layers, duplicated logic, circular dependencies, and uncontrolled N+1 database queries.
- Avoid inefficient per-record queries when a bounded, appropriate batch query can solve the same problem.
- Apply the detailed engineering standards in `.kiro/steering/`.
- Run only relevant validation and tests; do not repeat successful checks without a reason.

## 4. Security and Approval

- Enforce authentication, authorization, and moderation on the server.
- Never bypass administrator decisions or Human Approval Gates.
- AI-generated decisions are not administrator approval.
- Protect secrets, signing keys, and nonpublic data.
- Obtain explicit authorization before deployment, billing, external account changes, production settings, publishing or submission, destructive operations, and merging any change to the approval path (see the merge policy).

### Merge policy (standing authorization, set by the user on 2026-11-13)

A regular development PR is merged without waiting for a separate approval when `scripts/workflow/merge-pr.mjs` finds, for the PR's current head: Kiro independent review APPROVED and recorded, Codex Code Review completed on that head, no unresolved Codex review thread (any severity), the CI check `validate` passed on that head (typecheck, lint, unit and integration tests, build), mergeable and CLEAN, no failed or pending check. The rules are loaded from `origin/main`, so a PR cannot change the rules that judge it, and the merge is pinned to that exact commit. Reviewer approval is still not a substitute for these conditions.

The user still approves: PRs that touch the approval path (`AGENTS.md` at any depth, `.kiro/{agents,workflows,steering,skills,hooks,settings}/`, `scripts/workflow/`, `.github/`, `vitest.config.mts`, `.gitignore`, `.gitattributes`, `docs/Elseglow_設計正本.md`, `kiroween_kiro_handoff_v1/`; the list is `scripts/workflow/policy.mjs`), anything that changes PRD meaning or approved ADRs, and every external or irreversible action listed above.

The user records approval of an approval-path PR as an approving GitHub review on its current head, from an account listed in `APPROVERS` in `scripts/workflow/policy.mjs`. With that review and every condition above, `merge-pr.mjs` merges the PR. This works only when the workflow's `gh` account is not an approver, so the agent can never approve its own merge. While the workflow runs as an approver account, the gate refuses every approval-path PR and the user merges it. A new push invalidates the approval, and so does a later request for changes or a dismissal. Approval in chat, a comment or a label is not an approval record. The separation is real only when no approver credential is reachable from the agent's machine, because tests and npm scripts run branch code. The setup the user owns is in `.kiro/steering/delivery-cycle.md` ("Approval-path merges"). Until it is complete, the user merges approval-path PRs.

## 5. Agent Workflow

- Builder implements approved requirements and validates relevant behavior.
- Reviewer independently evaluates correctness, security, architecture, and specification compliance.
- Activate relevant Skills for specialized reviews.
- Record actual Kiro usage and verification evidence in `docs/kiro-harness-evidence.md`.
- Report what was changed, what was verified, and what remains unresolved.
- Never claim successful implementation or testing without evidence.