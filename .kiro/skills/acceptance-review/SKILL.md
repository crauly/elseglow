---
name: acceptance-review
description: Check Elseglow work against the approved acceptance criteria - PRD AC01-AC13, the ja/en translation requirements, UI and asset rules (brand hierarchy, 6 backgrounds, original icon, logged-out screen) and the hackathon submission conditions. Use at the end of an Implementation Plan step (A-F), before proposing a PR for integration, or when asked whether a feature is done.
---
# Acceptance review

## Applies to

- Completion of an Implementation Plan step A–F (see `docs/Elseglow_設計正本.md`, "工程5 Implementation Plan v1.0" §2, and START HERE v2.0 "Kiro実装の実行順序").
- A PR that claims to implement user-visible behavior.
- A pre-submission check.

## Inputs

1. The scope: step letter, PR, or feature list.
2. `.kiro/steering/project.md` (AC summary, ja/en, UI and assets, hackathon conditions).
3. The full AC wording in `docs/Elseglow_設計正本.md`, "Kiro引渡し用：PRD受け入れ条件" and "第2工程PRD完了承認".
4. `docs/Elseglow_設計正本.md` Part 1 (START HERE v2.0), sections "受入と提出条件", "UI・背景と権限境界", "提出版の言語仕様".
5. Evidence from the builder: test output, screenshots, recorded manual checks, `docs/kiro-harness-evidence.md`.
6. The code, to confirm that the evidence corresponds to the implementation.

## Verification procedure

1. List the criteria in scope. For a step, use the step's acceptance line in Implementation Plan v1.0 plus the ACs it implements. For a PR, use the ACs cited in its description.
2. For each criterion decide:
   - **Met**: code implements it and evidence shows it working (test output, screenshot or recorded manual check).
   - **Implemented, unverified**: code exists, but there is no evidence of it running.
   - **Not met**: missing or contradicts the criterion.
   - **Out of scope**: not part of this step.
3. Check for scope creep: features from the AC12 exclusion list, extra languages, public metrics, timestamps on public screens, a bottom tab bar or floating post button when logged out, `500` character limits or other mock values.
4. Check assets: icon files byte-identical to the handoff package (compare with `CHECKSUMS.sha256` where copied unchanged), only the 6 background ids, `background_id` stored, automatic selection when none chosen, text readable on each background.
5. Check brand: Elseglow as main heading, ひと灯り smaller beneath, the English subtitle in main brand placements.
6. For a pre-submission check also confirm: OSI license, committed root `/.kiro`, working URL available during judging and test login steps, video under 3 minutes, English submission text, category selected, submission before 2026-12-04 14:00 PST, Kiro usage claims matching `docs/kiro-harness-evidence.md`. Items requiring the user (publishing, submission) are reported, not performed.

Never mark a criterion Met without evidence. A passing unit test does not prove a UI criterion; a screenshot does not prove a server-side permission.

## Output

```
## Acceptance review: <scope>
Verdict: ACCEPTED | ACCEPTED WITH GAPS | NOT ACCEPTED
| Criterion | Status | Evidence (file, test, screenshot) | Gap |
|---|---|---|---|
| AC01 ... | Met / Implemented, unverified / Not met / Out of scope | ... | ... |
Scope creep: <none | list>
Asset and brand check: <result>
Needs user decision: <list>
Missing evidence to collect: <list>
```

Do not fix code and do not run commands. Request missing evidence from the builder.
