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
- Do not merge, force-push, or delete branches without explicit authorization.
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
- Obtain explicit authorization before deployment, billing, external account changes, destructive operations, or merging changes.

## 5. Agent Workflow

- Builder implements approved requirements and validates relevant behavior.
- Reviewer independently evaluates correctness, security, architecture, and specification compliance.
- Activate relevant Skills for specialized reviews.
- Record actual Kiro usage and verification evidence in `docs/kiro-harness-evidence.md`.
- Report what was changed, what was verified, and what remains unresolved.
- Never claim successful implementation or testing without evidence.