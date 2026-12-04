# Kiro harness evidence

Record of actual Kiro usage and verification. Only features that were really used are listed. Required by `AGENTS.md` §5.

## 2026-11-12: project configuration (Kiro IDE, Windows)

### Inputs read

- `AGENTS.md`, `Elseglow_Kiro_START_HERE_v2_2026-11-12.md`, `Elseglow_設計正本` (UTF-8 Markdown without extension, 827 lines: PRD AC01–AC13, ADR-001/002, Architecture v0.1–v0.3, Technical Design v0.1–v0.6, Implementation Plan v1.0, later decisions).
- `kiroween_kiro_handoff_v1/`: `README-KIRO.md`, `asset-manifest.json`, 20 files listed in `CHECKSUMS.sha256`.
- Google Doc SSOT (private): unauthenticated fetch returned HTTP 401. Not read.

### Created

| Path | Kiro feature |
|---|---|
| `.kiro/steering/project.md` | Steering (always) |
| `.kiro/steering/architecture.md` | Steering (always) |
| `.kiro/steering/coding-standards.md` | Steering (always) |
| `.kiro/steering/workflow.md` | Steering (always) |
| `.kiro/skills/auth-boundary-review/SKILL.md` | Agent Skill |
| `.kiro/skills/moderation-state-review/SKILL.md` | Agent Skill |
| `.kiro/skills/acceptance-review/SKILL.md` | Agent Skill |
| `.kiro/agents/elseglow-builder.md` | Custom agent |
| `.kiro/agents/elseglow-reviewer.md` | Custom agent (read-only tools + deny rules) |

Not created: hooks (no hook with a clear need and trigger was identified), workspace MCP config (none existed; the user-level config was left unchanged), `.kiro/specs/` (outside this task).

### Verification performed

| Check | Method | Result |
|---|---|---|
| Asset package integrity | SHA-256 of each file vs `CHECKSUMS.sha256` | 20/20 OK |
| Front matter syntax | js-yaml parse of all 9 files (temporary script, removed) | All parsed |
| Skill naming | `name` equals folder name, `[a-z0-9-]`, description ≤1024 chars | OK |
| Agent resources | `file://AGENTS.md` exists; no `hooks` field in agent files | OK |
| Consistency with design | Independent sub-agent read all design sources and the config | No behavioral contradiction; status/omission findings corrected |
| MCP `context7` | Called `resolve-library-id` for Next.js | Responded |
| MCP `playwright` | Tools present in session tool list | Loaded; no browser action run |
| MCP `supabase` | Enabled in user config, no tools exposed in the session | Not connected (likely needs sign-in); not attempted |
| MCP `github` | `disabled: true` in user config | Not checked by design |
| New custom agents visible to running session | `invoke_sub_agent elseglow-reviewer` | "not found in registry" (agents are loaded at session start) |

### Repository preparation (2026-11-12)

- Private Google Docs, Google Drive and Notion links were replaced with "（非公開リンクのため削除）" in START HERE, `Elseglow_設計正本`, `README-KIRO.md` and `README-ICON.md`. Public official URLs (contest rules, vendor docs, trademark offices) were kept.
- `CHECKSUMS.sha256` entries for the two README files were updated to their edited contents; images are unchanged and still match their original hashes.

### Design source unification (2026-11-12)

- Remote `origin/main` (`0f42732`, `docs/Elseglow_設計正本.md`) was merged into the local history with `--allow-unrelated-histories` on branch `chore/design-source-unify`. No history was rewritten on the remote.
- The repository doc was compared line by line with the previous local copies (START HERE v2.0 and the design log). Content missing from it was restored there: the START HERE sections "受領確認（未完の事項）" and "画像原本の受渡し完了", and the design log statements "実装実体の正本…`.kiro`に維持", "工程への影響…AC01〜AC13は維持", and "未接続事実". Link placeholders that pointed to the wrong target were corrected. The only dropped item is the Notion progress-link line.
- The root copies `Elseglow_設計正本` and `Elseglow_Kiro_START_HERE_v2_2026-11-12.md` were removed so there is one design source. `AGENTS.md`, steering, skills and agents now reference `docs/Elseglow_設計正本.md`.

## 2026-11-12: Implementation Plan step A (foundation)

Branch `feat/foundation-core` from `origin/main` after PR #1 was merged. Steering used: `architecture.md` (layers, DB access, auth), `coding-standards.md`, `workflow.md`. Next.js 16.4 guides read from `node_modules/next/dist/docs/` (Route Handlers, authentication with Cache Components, `cacheComponents`, data security / Server Action origin check).

| Check | Command | Result |
|---|---|---|
| Types | `npm run typecheck` | exit 0 |
| Lint | `npm run lint` | exit 0 |
| Unit tests | `npm test` | 4 files, 22 tests passed |
| Integration tests (PostgreSQL 17.11 in Docker) | `npm run test:integration` | 2 files, 16 tests passed |
| Revoke block is load-bearing | Applied 0001 without its Supabase-role revoke block to a pre-granted scratch DB | `anon` kept USAGE and INSERT, so the test would fail without the block |
| Migration CLI | `npm run db:migrate` twice on a scratch DB, once without env | applied, then "No pending migrations", then exit 1 |
| Production build | `npm run build` | succeeded; `/` static |

Review: `elseglow-reviewer` is loaded only at session start and was not available in this session, so a general sub-agent ran the `auth-boundary-review` checklist read-only. Verdict FAIL with two MAJOR findings, both fixed: `app_runtime` could INSERT an account with `role = 'admin'` (grants now limited to the SELECTs step A uses), and Server Actions relied on the Next.js host-based Origin check (now the shared `checkOrigin`). MINOR findings fixed: Supabase-role test pre-grants privileges, `service_role` covered, applied-but-missing migrations detected, runner comment corrected, tautological test removed, `APP_ORIGIN` requires https outside localhost. Deferred to step B: database-level 7-day session cap and column-limited session INSERT/revoke.

Not done (operator Human Gate, documented in `docs/database.md`): Supabase Data API disablement, migrations on the real project, runtime role password, Vercel environment variables.

## 2026-11-12: Delivery cycle (Kiro Workflows + Codex Code Review)

Kiro features used: Workflows (recipe `.kiro/workflows/elseglow-delivery.workflow.json`), custom agents `elseglow-builder` / `elseglow-reviewer` as workflow step agents, skills `auth-boundary-review` and `acceptance-review` (activated by the reviewer), `command` watch handler.

Design of the recipe, from the official docs (kiro.dev/docs/workflows, authoring, patterns):
- Shapes adapted from the bundled `feature-pipeline` (task loop + review loop with capped iterations) and `publish-pr` (watch + responder in a capped repeat). The bundled agents are not used: `wf-pr-responder` merges the base into the branch and resolves threads on its own, and `wf-coder` does not load the project's steering, permissions and asset protections.
- `github-pr` watch was evaluated and not used for the Codex wait: Codex records completion by editing its single summary comment and adding a reaction, and the docs state edits do not wake `github-pr`. With no CI checks, a clean Codex review would never wake it. `scripts/workflow/codex-watch.mjs` (a `command` watch) reads Codex's `codex-review-state:v1` marker for the current head, plus failed checks, conflicts and closure, through `gh`.

PR #2 through the cycle (actual results):

| Stage | Evidence |
|---|---|
| Kiro independent review | `elseglow-reviewer` (now loadable) reviewed head f4e8808: both earlier MAJOR findings fixed, VERDICT APPROVED, one MINOR recommended before merge (default privileges for Supabase API roles on future tables). |
| Fix + validation | 76b88cc; `npm run test:integration` 2 files, 17 tests passed. |
| Kiro delta review | Delta 76b88cc only: VERDICT APPROVED (MINOR: add `pg_default_acl` to the operator check, done in the harness PR). |
| Verdict on PR | Comment with `kiro-review:v1 sha=76b88cc… verdict=APPROVED`. |
| Codex Code Review | `@codex review` requested once; watch handler woke with `codex-clean` on 76b88cc, no threads. |
| Merge gate | `merge-gate.mjs`: pass, no failures. |
| Merge | `gh pr merge 2 --merge` → bc382f0. |

Script checks: watch handler on PR #2 returned `new-activity` (`codex-clean`) on the first poll and `idle` with the same cursor on the second; it runs under PowerShell (`'…' | node scripts/workflow/codex-watch.mjs`). Merge gate returned `Kiro review on head is missing` before the verdict was recorded and passed afterwards. Recipe structure checked with a script (unique ids, 10 steps, all repeats capped, watch idle timeout, template references resolve to earlier producers); Kiro's `validate_workflow` tool was not available to this session.

## 2026-11-13: Implementation Plan step B (authentication) via the elseglow-delivery recipe

Run mode: the session had no way to start `/workflow-run`, so the recipe steps were followed by hand in order (select-step from GitHub state, spec, tasks, Kiro review, PR, Codex, gate). Steering used: architecture.md (Authentication, Database access), coding-standards.md, workflow.md. Libraries: `@noble/curves` 2.4.0 and `@noble/hashes` 2.4.0 (pinned; TD v0.3 names the noble libraries), Web Crypto for PBKDF2 and AES-GCM. Spec: `.kiro/specs/step-b/tasks.md` (T1-T8).

| Check | Command | Result |
|---|---|---|
| Types | `npm run typecheck` | exit 0 |
| Lint | `npm run lint` | exit 0, no warnings |
| Unit tests | `npm test` | 6 files, 67 tests passed |
| Integration tests (PostgreSQL 17.11 in Docker) | `npm run test:integration` | 5 files, 60 tests passed (after the Kiro review fixes) |
| Build | `npm run build` | succeeded; `/api/auth/challenge`, `/verify`, `/logout` dynamic |
| Mutation check | removed `consumed_at is null` from the challenge consume statement | 2 reuse tests failed (restored afterwards) |
| Mutation check 2 | session cap changed back from `168 hours` to `7 days` | the DST test failed (restored afterwards) |
| Admin CLI | `npm run db:promote-admin` on a scratch DB | unknown key: exit 1, nothing changed; registered key: promoted, role `admin` |

Acceptance (Implementation Plan v1.0 §2 B): used, expired, wrong-purpose, wrong-key, wrong-origin and failed challenges cannot be reused (`auth-service.test.ts`); restoring the backup on a second device gives the same account id (`auth-api.test.ts`); no API creates an admin and `app_runtime` cannot promote (`promote-admin.test.ts`, `db-permissions.test.ts`); signature and backup tests pass (`signing.test.ts`, `backup.test.ts`).

Not covered in this step: no screens (step F), `actionActor` has no Server Action to run through yet, per-client rate limiting and PBKDF2 timing on real devices are open decisions listed in the spec.

## 2026-11-13: Merge policy, Workflows availability

- PR #4 (step B) merged at c13800e after the gate passed (Kiro APPROVED and Codex clean on 344ca83).
- Standing merge authorization from the user: `AGENTS.md` (Merge policy), `.kiro/steering/workflow.md`, `.kiro/steering/project.md`, builder rules and the recipe merge step. `scripts/workflow/merge-pr.mjs` is the only merge path: it re-evaluates `gate.mjs` for the current head, refuses PRs touching the approval path (`policy.mjs`), and merges with `--match-head-commit`. Gate tests: `scripts/workflow/gate.test.mjs` (unit project, 91 tests passed in total).
- Kiro Workflows could not be started: `kiroAgent.workflows.enabled` is not set, so no workflow tool was available in the session. Changing the IDE user settings from the agent was blocked by Kiro and was not worked around. The recipe steps were followed by hand.
- The agent shell failed for every command (exit 256, msys `bash.exe.stackdump`) until the IDE was restarted.

## 2026-11-13: Implementation Plan step C (feed, posting, backgrounds, history, deletion)

Recipe steps followed by hand (Workflows not enabled in the IDE). Spec: `.kiro/specs/step-c/tasks.md` (T1-T6), including the point-conversion decision the design left to this step. Next.js guides read from `node_modules/next/dist/docs/`: Route Handlers, `connection()` (the dev prerender check flagged `new Date()` in the session check until `viewer()` called `connection()` first).

| Check | Command | Result |
|---|---|---|
| Types / lint | `npm run typecheck`, `npm run lint` | exit 0 / exit 0 |
| Unit | `npm test` | 9 files, 115 tests passed |
| Integration (PostgreSQL 17.11) | `npm run test:integration` | 8 files, 124 tests passed |
| Build | `npm run build` | succeeded; `/`, `/post`, `/me` partial prerender |
| Screens (Playwright MCP, 390x844, `next dev` on a scratch DB) | logged-out `/` | brand order Elseglow / ひと灯り / subtitle; post on its background; no bottom nav, no fixed element, no `<time>` |
| | signed-in `/` | bottom nav present, still no `<time>` |
| | `/post` | 10 Japanese characters → "残り 20 ポイント"; 32 → "2 ポイント多い…", Send disabled; background chosen; accepted message |
| | `/me` | own posts with date and status ("確認中", "公開中"), delete buttons |

## 2026-11-13: Implementation Plan step C merged; step D (pre-publication review)

Step C: PR #6, Kiro review CHANGES_REQUESTED → fixed → APPROVED; CI caught a test type error (fixed); Codex raised 6 P2 findings on aa57515, all fixed in one commit and resolved; Codex clean on 92ab15a; merged by `merge-pr.mjs` under the standing merge policy (first automatic merge).

Step D (recipe steps followed by hand; Workflows not enabled in the IDE). Spec: `.kiro/specs/step-d/tasks.md` (T1-T7).

| Check | Command | Result |
|---|---|---|
| Types / lint | `npm run typecheck`, `npm run lint` | exit 0 / exit 0 |
| Unit | `npm test` | 12 files, 167 tests passed |
| Integration (PostgreSQL 17.11) | `npm run test:integration` | 11 files, 164 tests passed |
| Build | `npm run build` | succeeded |
| Mutation | drop `review_attempt_id` from the conditional apply | lease-takeover test fails |
| Mutation | drop `review_revision` and `review_attempt_id` | old-revision and lease-takeover tests fail |
| Screens (Playwright MCP, `MODERATION_PROVIDER=local-fake`) | `/post` | emoji/kaomoji/link notice with the rules, text kept; rejection shows the criterion and explanation, text kept; revision published; appeal → "運営の確認待ち" |

No production AI provider is connected (Human Gate): without `MODERATION_PROVIDER` every review fails safe and posts stay `reviewing`.

## 2026-11-13: Implementation Plan step D merged; step E (thank-yous, reports, moderator decisions, settings)

Step D: PR #7, Kiro review MAJOR (AC07 certainty) fixed → APPROVED; Codex P2 (status button) fixed and resolved; merged by `merge-pr.mjs`.

Step E (recipe steps followed by hand; Workflows not enabled in the IDE). Spec: `.kiro/specs/step-e/tasks.md` (T1-T7), with the reaction codes, report reasons, inbox without counts, rule-version activation and moderator rejection wording decided there.

| Check | Command | Result |
|---|---|---|
| Types / lint | `npm run typecheck`, `npm run lint` | exit 0 / exit 0 (typecheck first caught handler types hidden by a cast in the new API test; fixed) |
| Unit | `npm test` | 13 files, 173 tests passed |
| Integration (PostgreSQL 17.11) | `npm run test:integration` | 14 files, 188 tests passed |
| Build | `npm run build` | succeeded; `/admin` partial prerender, admin APIs dynamic |
| Screens (Playwright MCP, 390x844, `next dev` on a scratch DB, `MODERATION_PROVIDER=local-fake`) | reader on `/` | "ありがとう" → "届けました…"; second phrase → limit message (409), nothing added; report with a reason → "受け付けました…", report form closes |
| | author on `/me` | "届いた気持ち" lists the post and the phrase, no sender, no count |
| | regular account on `/admin` | "このページは運営担当者だけが使えます。", no moderation link |
| | admin on `/admin` | held post with the rules of its pinned version; reject with a rule and message; report kept; report unpublished; point limit saved; DB rows show `decided_by` on both admin reviews, both reports resolved, post `unpublished` |
| | author on `/me` (en) | moderator rejection worded "After review, a moderator found…", no certainty sentence, no appeal button; AI rejection keeps the appeal |

The dev server log was first written inside the repository, which made `next dev` recompile and reload in a loop; it now goes to the temp directory.

### Not verified (harness, all steps)

- Steering, skills and agents being loaded by the IDE after a reload.
- Reviewer write/shell denial at run time.
- Whether the agent permission globs match Windows paths as intended.

## 2026-11-13: Permissions for the unattended delivery cycle

Stop observed: before pushing step E and opening its PR, Kiro blocked a chained command (heredoc, `node.exe`, `gh pr create`) with "Kiro blocked this action".

Cause:

- The session policy was the user-scoped `permissions.yaml`, built from earlier "Always allow" clicks (`git *`, `node.exe *`, `npm *` and others). It had no rule for `gh` or for `node scripts/workflow/*`, so those calls went to the "Approve for me" classifier.
- The builder agent's `allow` rules do not lift that, because a sub-agent call also needs the parent policy (kiro.dev/docs/custom-agents/subagents.md).
- The builder's own `ask` on `git merge*` would also have stopped the routine `git merge --ff-only origin/main`, because deny > ask > allow.
- `codex-watch.mjs` had no rule.
- The broad user rules also let pushes to `main`, force pushes and `npm publish` through without asking.

Fix (approval-path PR):

- One shell rule set lives in `.kiro/agents/elseglow-builder.md` and in the session template `scripts/workflow/permissions.workspace.yaml`, which the user installs.
- It allows the recipe's exact command forms. It excludes redirects, command substitution, `--output` (except the two review-diff files) and flags that force, discard, skip hooks or amend. It denies the Human Gates.
- The recipe runs one command per call, writes review diffs with `git diff --output=...` and passes the PR body with `--body-file`.
- `codex-watch.mjs --input <file>` lets the hand-run watch work without a pipe.
- `workflow.md` gained a "Permissions" bullet.
- `scripts/workflow/permissions.test.mjs` checks:
  - both copies are identical;
  - every recipe command is allowed;
  - the npm scripts named in the rules exist;
  - Human Gates are deny or ask;
  - write, discard and other-repo variants of allowed prefixes are not allowed.

Kiro review on 4ccc1d9: CHANGES_REQUESTED (allowed `git diff*`/`git show*` could write through redirects or `--output`; `npm run *` ran any script; over-broad `git switch`/`add`/`commit`/`fetch`; the test splitter and the evidence structure). All addressed in ba0f9cb. Delta review on ba0f9cb: CHANGES_REQUESTED. A `String.replace` replacement containing `$` and a backtick had pasted a copy of the builder file into its prose (BLOCKER), and `-Rowner/repo` passed the `gh* -R *` deny (MAJOR). Fixed in the next commit: the builder file is rebuilt with the write tool, a test asserts one frontmatter block, the deny is `gh*-R*`, and commit `-n` is excluded at the end of the command too.

| Check | Command | Result |
|---|---|---|
| Consistency | `npx vitest run --project unit scripts/workflow/permissions.test.mjs` | 9 passed |
| Mutation | append a second frontmatter block to the builder file | 1 failed: "keeps the builder agent file a single document" |
| Mutation | drop the `git merge` exclusion from the builder | 1 failed: `expected [ 'git merge origin/main', …(1) ] to deeply equal []` |
| Mutation | drop the `*>*` exclusion from both copies | 2 failed (Human Gates cases name `git diff --stat > scripts/workflow/merge-pr.mjs`) |
| Mutation | drop `node*..*` from the template only | 2 failed, including "uses one shell rule set for the builder agent and the session template" |

Kiro docs used (through the `introspect` agent and web fetch): permissions.md, custom-agents/subagents.md, workflows.md.

Stop found while updating this PR with `main`: `git merge origin/main` opened an editor for the merge message and hung the call. The recipe and both rule copies now use `git merge --no-edit origin/main`, and the plain form asks.

### Not verified (permissions)

- That Kiro loads the workspace `permissions.yaml` from `~/.kiro/workspace-roots/<hash>/` for this workspace, and which hash that is.
- That `exclude`, the `subagent` capability and `fs_write` `ask` behave as documented in that file.
- That Kiro's parser splits compound and quoted commands the way the test models it.
- An unattended run with the template installed. This is checked after the user installs it.

## 2026-11-13: Step E merged; Implementation Plan step F (ja/en, translation, account screens, finish)

Step E: PR #9.
- Codex round 1 raised 1 P1 and 4 P2. All were fixed: revision-bound moderator decisions, the report locked in the unpublish transaction, versioned history labels, report history, and an inbox refresh after delete.
- Codex round 2 raised 1 P2: owner rejection labels came from the newest rule version. It was fixed.
- Kiro delta reviews approved each head.
- Merged by `merge-pr.mjs` at 1ca89f1.

Step F (recipe steps followed by hand). Spec: `.kiro/specs/step-f/tasks.md` (T1-T6). It records the decisions on the translation cache location, key and output check.

| Check | Command | Result |
|---|---|---|
| Types / lint | `npm run typecheck`, `npm run lint` | exit 0 / no errors in the repository sources |
| Unit | `npm test` | 14 files, 176 tests passed (incl. icon checksums against `CHECKSUMS.sha256`, translation provider refused in production) |
| Integration (PostgreSQL 17) | `npm run test:integration` | 15 files, 200 tests passed (runtime grants on `post_translations`; deletion racing a translation store in both orders; `translation.test.ts`: reuse per version/target/engine, fallback on error/empty/invalid/timeout/no engine, nothing for held/unpublished/deleted, deletion erases, runtime role cannot rewrite, public API shape) |
| Build | `npm run build` | succeeded; `/account` partial prerender; built CSS has the page background |
| Icons | sha256 of `public/icons/icon-*.png` vs `kiroween_kiro_handoff_v1/assets/app-icon/` | 6/6 identical |

Screens were checked with Playwright MCP, `next dev` on a scratch DB and both providers `local-fake`:

| Screen | Result |
|---|---|
| Logged out `/` (ja) | no bottom nav; language selector and "ログイン・はじめる" at the top; document `lang` ja; empty-state text |
| `/account` create | passphrase → backup file `elseglow-key-backup.json` downloaded → signed in; bottom nav appears; "save backup" offered |
| `/post` → `/` in English | post published; UI in English; post shown as translation with "Translated from Japanese"; "Show original" shows the Japanese original labelled "Original (Japanese)"; `lang` follows the shown text |
| Sign out / sign in | wrong passphrase → "The passphrase seems wrong, or the file is damaged."; correct passphrase → signed in |
| Fresh browser profile (1280×900) | no local key; restore with the downloaded file (wrong passphrase refused, right one signs in to the same account and sees the post) |
| Keyboard / console | first Tab reaches the language selector; no console errors after fixing duplicate sibling keys |

Fixes found during the screen check:
- the signed-in view did not see a key saved in the same session;
- sibling components in the feed shared a React key.

Readability: post text sits on a white 80% backing over every background. Worst case, a black image under the backing gives a contrast ratio of about 9:1 with stone-800 text. The backgrounds themselves are not modified.

Kiro review on ea4e947: CHANGES_REQUESTED.
- MAJOR: "Create" and "Restore" could silently overwrite this device's only key copy.
- MINOR:
  - a key save failure after registration was reported as a connection error;
  - the README listed Playwright in the stack and had a "without personal data" heading;
  - grant and race tests were missing;
  - the production refusal of the fake translator was untested.
- NIT: the cookie name was duplicated; the engine "none" queried the cache; the translation query schema was strict.

All fixed except the static root `lang` and the per-client limit, which are recorded as follow-ups for the owner.

| Check | Command | Result |
|---|---|---|
| Mutation | remove the translation delete from `deleteOwnPost` | 2 failed, including the race test |

Playwright (fresh profile, scratch DB) checked the replace-key fix:
- the first visit shows no confirmation;
- with a local key, "Create" is disabled until "Replace the key on this device" is ticked;
- restoring another account's backup without the tick shows the replace message, and with it signs in;
- restoring the same account's backup needs no confirmation.

Codex on e77a472 raised 1 P2: after a failed local save, "save the backup" could hand out the previous account's key. The fix:
- the signed-in account's record is kept in memory whether or not saving succeeds;
- the account page passes the session key's fingerprint, so a backup is offered only when the device key matches.

Playwright checked it in a fresh profile, scratch DB:
- with the session's own key, the backup is offered;
- with account A's record forced into IndexedDB while signed in as B, no backup is offered and "This device does not hold this account's key…" is shown.

Not verified:
- Real translation quality: no engine is connected (Human Gate).
- Deployment.
- In `next dev` the page background CSS stayed stale after an edit; it was checked in the production build instead.

## 2026-11-13: Shared Supabase project (GitHub issue #12)

Elseglow moves into the existing Supabase project `chef-ai-workspace`, which it shares with Chef AI. Its `public` schema, Data API and grants stay unchanged.

Changes:
- `0001_foundation.sql` no longer contains the database-wide `revoke create on schema public from public`. It had not been applied to the shared project (issue #12).
- New `0007_shared_database.sql` seals every `app_private` object against PUBLIC and the API roles.
- New read-only verifier `npm run db:verify-shared` (`db/verify-shared.ts`).
- Docs: `docs/database.md`, `.kiro/steering/architecture.md`, the auth-boundary skill, and a dated decision in the design log.

| Check | Command | Result |
|---|---|---|
| Types / lint | `npm run typecheck`, `npm run lint` | exit 0 / no problems |
| Unit | `npm test` | 15 files, 185 passed |
| Integration (PostgreSQL 17) | `npm run test:integration` | 16 files, 233 passed |
| Build | `npm run build` | succeeded |
| Mutation | remove `0007_shared_database.sql` | 2 failed (verification, sealing) |
| Mutation | put the old `revoke create on schema public from public` back into 0001 | 1 failed (static check of 0001) |

The integration run includes `shared-database.test.ts`:
- a modelled `public` schema of the other application: tables with API-role grants, RLS, a policy, a function, default privileges, and `authenticator` exposing `public`;
- a fingerprint of the covered properties outside `app_private` (`OUTSIDE_COVERAGE`), which is unchanged after all migrations;
- the other application still readable as `anon`;
- `app_private` unreachable for the API roles;
- `app_runtime` without table privileges or CREATE in `public`;
- the verifier flags an exposed `app_private` and a leaked grant;
- a static check that no migration acts outside `app_private`.

Every test database now starts with global default grants to the API roles. The old test "later tables do not inherit grants" was wrong under that condition: global defaults cannot be revoked per schema. It now documents why every migration seals what it creates.

The old global revoke was a no-op on PostgreSQL 17, so the fingerprint did not change when it was put back. The static check caught it.

Kiro review on 801ed94 (run through `agent://elseglow-reviewer`, because the sub-agent tool was not available in this session): CHANGES_REQUESTED.
- MAJOR: the exposure check passed when the setting was not visible.
- MAJOR: the fingerprint was claimed to cover "everything outside `app_private`".
- MINOR:
  - owner membership was checked with USAGE instead of MEMBER;
  - the static scan had gaps (other schemas and roles, membership grants, database changes, unqualified objects, comment stripping);
  - there was no check for a pre-existing `app_runtime`;
  - "no access to `public`" was overclaimed (PUBLIC EXECUTE on functions);
  - the sealing wording was inaccurate.

All fixed:
- the exposure check has an `unverified` status that fails until the operator confirms the dashboard (`--exposed-schemas-confirmed`);
- the fingerprint now also covers column ACLs, memberships, types, languages, triggers, event triggers, extensions, publications, database ACL and per-database settings, and the docs name the coverage;
- membership is checked with MEMBER;
- the static scanner is quote-aware, requires `app_private`-qualified creates, and has a test per caught case;
- `--outside-only` reports `appRuntimeExists`;
- PUBLIC EXECUTE on other applications' functions is reported and documented as an accepted residual.

Codex on 5d5b34f (PR #13) raised 2 findings:
- P1: the documented pre-migration baseline (`--outside-only`) failed because the default-privilege query cast `'app_private'::regnamespace` before the schema existed.
- P2: the runtime isolation check ignored column grants to PUBLIC.

Both are fixed:
- the query uses `to_regnamespace`;
- a new test runs the real procedure on a database without `app_private`: baseline, migrate, the same fingerprint, no failed check;
- the runtime check also uses `has_any_column_privilege`;
- a test with a PUBLIC column grant on the modelled `public.menus` makes it fail.

Mutation: restoring the cast fails the new test with `schema "app_private" does not exist`.

Not verified, because these wait for the user to approve the PR and the operator to act:
- the real project's exposed schemas;
- the migrations on `chef-ai-workspace`;
- the before/after fingerprint on the real project.

## 2026-11-14: Migrations applied to chef-ai-workspace; verifier fix for schema USAGE

The user approved it, then the operator procedure in `docs/database.md` ran from the agent session:
- The owner connection string was entered by the user with hidden input into a file outside the repository. It was passed only to child processes and never shown or stored elsewhere.
- Every step began with a target check that does not connect: project ref `dfvryaybdelgjxihdmth`, role `postgres`, session pooler.
- Step 2 baseline: `appRuntimeExists` false, `outsideFingerprint` `1d94bf3a…5fb8fffb9`.
- Step 3: the 7 migrations from `origin/main` 8cf7f99 were applied in one transaction. The tree was clean and the fingerprint was re-checked just before.
- Step 4, using the user's dashboard confirmation (exposed schemas `graphql_public` and `public`):
  - the fingerprint is unchanged;
  - every `app_private` check passed;
  - one check failed: `app_runtime` "privilege outside app_private" on `extensions.pg_stat_statements` and `extensions.pg_stat_statements_info`.
- A read-only inspection showed both views belong to the `pg_stat_statements` extension and are SELECT for PUBLIC. `app_runtime` has no USAGE on `extensions` and is not in `pg_read_all_stats`, so it cannot reach them. The failure was a false positive: the check ignored schema USAGE.
- The runtime login (step 5) was not enabled.

Fix: effective access now requires a table or column privilege **and** USAGE on the object's schema. Privileges without schema USAGE are listed in a new informational check, as latent.

| Check | Command | Result |
|---|---|---|
| Types / lint | `npm run typecheck`, `npx eslint src db tests scripts` | exit 0 / exit 0 |
| Unit | `npm test` | 15 files, 185 passed |
| Integration (local PostgreSQL 17) | `npm run test:integration` | 16 files, 236 passed (incl. USAGE granted directly to `app_runtime`) |
| Mutation | drop the schema-USAGE condition | 5 failed, including the fresh-project procedure |

The model gained an `extensions` schema with USAGE for the API roles only and a view SELECT-able by PUBLIC.
- Without schema USAGE: no failure, the view is listed as latent, and PostgreSQL denies `app_runtime`.
- With USAGE granted to PUBLIC: the check fails naming the view, and `app_runtime` can read it.

## 2026-11-14: Runtime login enabled on chef-ai-workspace (operator step 5)

Before this step, `docs/database.md` still said `app_runtime` "cannot read `app_settings`", a sentence from step B. The step stopped for the user. The user confirmed that the grants from 0003 and 0005 are required (AC04, AC10, admin settings). PR #15 replaced the sentence with the runtime grants table. No DB permission was changed.

Step 5, with the user's approval:
- The password was generated locally (`crypto.randomBytes(32)`) and kept only in a user-only file outside the repository.
- The database received a SCRAM-SHA-256 verifier, not the plaintext: `alter role app_runtime with login password '<verifier>'`, run once.
- Before applying, a throwaway role on the local test server confirmed the verifier format. Recorded: `{"storedAsScram":true,"correctPasswordLogsIn":true,"wrongPasswordRefused":true}`.
- The guard and the statement ran in one transaction. Role state after (recorded): `login` true; `super`, `inherit`, `createrole`, `createdb`, `replication`, `bypassrls` false; `memberships` 0; `connlimit` -1; `validUntil` null.
- The user deleted the owner connection file afterwards.

Verification as `app_runtime` through its own connection (session pooler, `server_version_num` 170011). These 8 checks were recorded, all `pass`:
1. connected as app_runtime through the runtime connection (`current_user` and `session_user` `app_runtime`)
2. reads only what the grants allow in app_private (`app_settings` 2 rows readable; no update on `accounts`, no insert of `accounts.role`, no read of `schema_migrations`)
3. app_settings: read and value updates only. Privilege functions for `value` UPDATE true; `key` UPDATE, INSERT, DELETE false. `updated_at` was not tested separately.
4. cannot delete posts
5. cannot create objects in app_private or public
6. denied: migration bookkeeping (42501)
7. denied: the other application's tables in public (42501)
8. denied: extensions views, no schema USAGE (42501)

Owner connection, READ ONLY: `db:verify-shared --exposed-schemas-confirmed` gave `ok: true`. `outsideFingerprint` `1d94bf3a…5fb8fffb9` is unchanged.

Not done: Vercel `DATABASE_URL`, deployment (Human Gates).

## 2026-11-14: First live Gemini calls (free quota, test posts)

The user created a Gemini API key, which is an authorization key, the default for new AI Studio keys since 2026-05-28. The key was entered with hidden input into a user-only file outside the repository and was never shown. The calls ran from the local machine against `gemini-3.1-flash-lite`, using fictional test posts only. No deployment and no billing were involved. Rule version 1 came from a throwaway local test database.

First run, on `main` 86377b2, 8 calls:
- Both rejections were valid: `off_purpose` and `advertising`, certainty `certain`. The structured-output form of the nullable `certainty` field is accepted by the API.
- Both posts that should publish failed validation as `malformed`. A diagnostic call showed the cause: the correct verdict, `publish` with `certainty: null`, carried `user_message: ""`.
- 2 of 4 translations hit the 5 s timeout. The other calls took about 1.0 to 1.5 s, and a re-measured translation took 1.2 s. Both timed-out translations fell back to the original as designed.

Fix:
- An empty `user_message` is accepted for publish and hold and stored as null. The screen shows its own catalog text for those verdicts.
- A rejection still needs a message, because the author is shown it (AC07). A new failure code `reject_without_message` covers this.
- The prompt asks for a one-sentence message, never empty for a rejection.
- The translation timeout is now 8 s, the same as the review timeout.

Second run, with the fix, 8 calls: all valid.

| Case | Result | Time |
|---|---|---|
| ja small joy | publish | 1.6 s |
| ja asks for advice | reject `off_purpose`, certain | 3.6 s |
| en small joy | publish | 1.3 s |
| en advertising | reject `advertising`, certain | 3.5 s |

Translations kept the tone, including the ambiguous "なんとなく…" and the understated "That's all." → "それだけ。":

| Direction | Time |
|---|---|
| ja → en | 3.4 s |
| ja → en | 1.1 s |
| en → ja | 1.7 s |
| en → ja | 0.8 s |

The full results are in local, gitignored files and contain no key.

| Check | Command | Result |
|---|---|---|
| Unit | `npm test` | 16 files, 203 passed |
| Integration | `npm run test:integration` | 16 files, 240 passed (incl. an empty message end to end) |
| Types / lint / build | `npm run typecheck`, `npx eslint src db tests scripts`, `npm run build` | exit 0 / exit 0 / succeeded |

## 2026-11-14: ADR-003 proposal (「言の葉のしおり」page), documentation only

| Used | What it produced | How it was verified |
|---|---|---|
| Steering (`project.md`, `architecture.md`, `coding-standards.md`, `workflow.md`), design SSOT | `docs/adr/ADR-003-kotonoha-shiori.md`, a proposal checked section by section against the SSOT headings | Section 2 table cites each SSOT heading |
| Agent `elseglow-reviewer` (with `acceptance-review`), round 1 | 3 MEDIUM, 5 LOW findings and acceptance-criteria gaps | `VERDICT: CHANGES_REQUESTED`; all findings fixed |
| Agent `elseglow-reviewer`, delta round | All findings confirmed fixed; one minor note on SH-05, folded in | `VERDICT: APPROVED` |
| Agent `elseglow-reviewer`, after the user's revision request (decide technical items in the ADR, keep only human approvals, keep the approval boundary) | Two wording notes, applied as suggested | `VERDICT: APPROVED` |

No code, tests or settings were changed; no tests were run. `scripts/workflow/policy.mjs` is unchanged. The ADR is not adopted: adoption is a Human Gate, and the builder does not merge this PR.

## 2026-11-14: ADR-003 adopted; 言の葉のしおり implemented (PR #20 merged, PR #21 data)

| Used | What it produced | How it was verified |
|---|---|---|
| Spec `.kiro/specs/shiori/tasks.md` | Page, data schema, selection, threshold, tests (PR #20) | `elseglow-reviewer`: APPROVED with minor findings on b47604e; fixes on 74d7c6a APPROVED in a delta review, recorded with `pr-thread.mjs kiro-verdict` |
| Codex Code Review, `codex-watch.mjs`, `merge-pr.mjs` | Codex clean on 74d7c6a; gate passed; PR #20 merged into `main` (4b03b06) | Watch payload `codex-clean`, `mergeStateStatus` CLEAN, CI `validate` passed |
| Web sources (Aozora Bunko, Project Gutenberg), downloaded and compared character by character | 15 entries with edition, locator and rights basis (PR #21) | SH-04 schema and `checkFormat` over all entries; the user checks translations and rights before merging #21 |
| Playwright MCP | Logged-out page at 375 px and 1280 px, ja and en | One-row top bar, no overflow, no bottom nav, `lang` on quote and original; `Cache-Control: private, no-store`; random per request; `after` excluded |

| Check | Command | Result |
|---|---|---|
| Unit | `npm test` | 17 files, 220 passed |
| Types / lint / build | `npm run typecheck`, `npx eslint src db tests scripts`, `npm run build` | exit 0 / clean / succeeded (`/shiori` 404 without data, ◐ with data) |

The signed-in view was checked later; see the next entry.

## 2026-11-14: 言の葉のしおり entries revised; merge procedure for the data PR

| Used | What it produced | How it was verified |
|---|---|---|
| ADR-003 5.1 re-check (Kiro builder, then `elseglow-reviewer`) | Four PR #21 entries changed: `kusamakura-yamaji` → `ichiaku-shibutami` (a verdict on the world), `dickinson-hope` → `dickinson-a-day` (named an emotion, cut at a comma), `leaves-grass-journey-work` → `leaves-grass-child` (cut at a comma), `endymion-beauty` extended to its complete first sentence | Originals compared with the downloaded Aozora Bunko and Project Gutenberg texts; reviewer APPROVED 100b7ee and b44e013 |
| Codex Code Review | PR #19 at e574786 and PR #21 at b44e013: completed, no findings | `codex-review-state:v1` commit equals each head; no unresolved threads; CI `validate` passed |
| ADR-003 amendment (PR #19) | The data PR merges through `merge-pr.mjs` after the user's content approval is recorded on the PR for its head; the ADR PR itself still waits for the user (design SSOT is on the approval path) | `policy.mjs` and `merge-pr.mjs` unchanged |
| Playwright MCP, local `next start` on PR #21's head with a migrated local database | Signed-in `/shiori` at 375 px: bottom tabs shown with no item current, the しおり link `aria-current="page"`, no horizontal overflow | Screenshot and DOM check |
| `curl`, same server | 150 consecutive picks following the "another" link: all 15 ids appeared, 0 consecutive repeats; English title "Leaves of Words" with the `en` cookie | Command output |
| Contrast (WCAG formula, Tailwind colors approximated in hex) | Smallest text: stone-500 on the card 4.71:1; stone-600 7.51:1; white on the button 5.36:1 | All at or above AA 4.5:1 |

| Check | Command | Result |
|---|---|---|
| Unit (shiori) | `npx vitest run --project unit src/shared/shiori` | 17 passed (15 entries: schema, unique ids, `checkFormat`) |
| CI | `validate` on PR #21 b44e013 | passed |

Not verified: the hosted deployment (not deployed).

## 2026-11-15: 言の葉のしおり integrated into main

| What | Result | How it was verified |
|---|---|---|
| PR #19 (ADR-003, design SSOT adoption record) | Merged by the user as 9a84271, head 7ad2f02 | `gh pr view`; on PR #19, the comment `kiro-review:v1 sha=7ad2f02… verdict=APPROVED` and the Codex `codex-review-state:v1` with `commit_sha` 7ad2f02, `status` completed, no findings |
| PR #21 (15 entries) | Merged by the user as e831f52, head b44e013. The user's merge is the content approval of the 15 entries (ADR-003 5.5) | Same; CI `validate` passed on b44e013 |
| Code on `main` | Identical to the verified PR #21 head: `git diff b44e013 origin/main -- src db tests .kiro/specs` is empty; docs identical to 7ad2f02 | Command output |

Approval route for #21: before merging, the builder said the merge of #21 would be recorded as approval of its 15 entries; the user replied "取り敢えずオープンのPR全てmergeするよ" and merged head b44e013 from GitHub. This user merge takes the place of the ADR-003 5.5 steps (an approval comment recorded by the builder, then `merge-pr.mjs`); the approval is recorded here.

The page checks recorded on 2026-11-14 (random over all 15, no consecutive repeat, ja/en, original toggle, logged out and signed in, 375 px and 1280 px, contrast) were run on that head and apply to `main` unchanged.

Open: PR #22 (approval-path merges through an approver's GitHub review) waits for the user. Not verified: the hosted deployment (not deployed).

## 2026-11-15: ADR-004 しおりの背景 (backgrounds, UI refresh, admin management)
| Used | What it produced | How it was verified |
|---|---|---|
| Kiro builder, `elseglow-reviewer` (several rounds) | ADR-004 `docs/adr/ADR-004-shiori-backgrounds-cms.md`; adopted by the user on 2026-11-15 (ADR 7.3: design, lossy WebP delivery copies, image origin and use) | Reviewer APPROVED b92f0e1; PR #24 merged through `merge-pr.mjs` (Codex completed with no findings, CI `validate` passed) |
| Spec `.kiro/specs/shiori-backgrounds/tasks.md` | Part 1: 5 built-in backgrounds, two-line title, ≥85% white backing. Part 2: admin management | Tasks checked off per PR |
| `elseglow-reviewer` with `acceptance-review` | PR #25 (part 1) APPROVED at 93e153a, with 5 minor points carried into part 2 | Verdict recorded with `pr-thread.mjs kiro-verdict`; Codex completed on 93e153a with no findings; CI passed; merged through `merge-pr.mjs` as d28e25f |
| `elseglow-reviewer` | PR #26 (adoption record in the design SSOT): APPROVED 6bebc55 with one minor wording point, fixed, delta APPROVED 397973f | Waits for the user's approving GitHub review (approval path) |
| Playwright MCP, local `next start` with a migrated local database (part 1) | 375 px and 1280 px logged out: all text on the backing, readable | Screenshots |
| `curl`, local server (part 2 branch) | 30 requests with no added image: all 5 built-in ids appeared (8/7/6/5/4). After one added image was enabled, 60 requests: the added id 5 times, each built-in 8 to 13 times. Public image route: `200`, `image/webp`, `nosniff`, `no-cache`, ETag | Command output |
| Playwright MCP, signed-in admin on the local server (part 2) | Admin section: a 4 MB file is refused in the browser with the gentle message and no request is sent (SB-13); a 2.4 MB PNG is added disabled, previewed behind the words, enabled. English UI with a translated entry and the original opened; the background reaches the bottom edge signed in (under the tab bar) and signed out (no tab bar) at 375 px and 1280 px | Screenshots and DOM checks (`[data-testid=shiori-background]` bottom = viewport bottom; no `bottom-nav` when signed out) |

| Check | Command | Result |
|---|---|---|
| Types / lint / build | `npm run typecheck`, `npx eslint src db tests scripts`, `npm run build` | exit 0 / clean / succeeded |
| Unit | `npm test` | 21 files, 278 passed (SB-01..SB-05, SB-07, SB-08, SB-13, SB-02 with a failing fake client, SH-05 guard narrowed to the backgrounds service) |
| Integration | `TEST_DATABASE_URL=postgres://postgres:postgres@127.0.0.1:54329/postgres npm run test:integration` | 17 files, 250 passed (SB-06, SB-07 route limits, SB-09, SB-10 concurrent adds, SB-11, SB-12 grants and sealing) |

Migration 0008 on the shared database: applied with the user's approval, see the next entry. Not verified: the hosted deployment (not deployed).

## 2026-11-15: Migration 0008 applied to chef-ai-workspace; final check of 言の葉のしおり

The user approved the application after the pre-checks below. The operator procedure in `docs/database.md` ran from the agent session.

- The owner connection was entered by the user in a local password window (`Database password` only; host, port and role were filled in from the existing runtime connection). It was written to a file outside the repository and passed only to child processes. It was never printed. A first attempt failed authentication because the dashboard placeholder `[YOUR-PASSWORD]` was saved; nothing was read or changed then.
- Pre-checks, all read-only:
  - Target check without connecting: Session pooler `aws-0-ap-northeast-1`, port 5432, role `postgres.dfvryaybdelgjxihdmth`, database `postgres`.
  - Database size 13 MB of the 500 MB Free limit (headroom about 487 MB; 0008 adds at most 20 MB); `app_private` 0.4 MB; applied 0001–0007.
  - `db:verify-shared --outside-only`: `outsideFingerprint` `1d94bf3a…5fb8fffb9`, equal to the 2026-11-14 record.
  - `db:verify-shared --exposed-schemas-confirmed`: `ok: true` (operator step 1 was not repeated: the flag relies on the user's dashboard confirmation of 2026-11-14, exposed schemas `graphql_public` and `public`); the latent and PUBLIC-function lists equal the earlier ones, with no SECURITY DEFINER function.
- Applied from a clean `main` af4891d: `db:migrate` printed `Applied: 0008_shiori_backgrounds`.
- After:
  - `db:verify-shared --exposed-schemas-confirmed`: `ok: true`, `outsideFingerprint` unchanged, no check details changed.
  - Read-only check of the new table: `app_runtime` has SELECT, INSERT and DELETE and column UPDATE on `enabled` only; `anon`, `authenticated`, `service_role` and PUBLIC have nothing; 0 rows; migrations 0001–0008. Output saved after the review as `.kiro/workflow-output/shared-0008-check.json` (gitignored run artifact). The size, `Applied:` and `app_runtime` outputs were read in the session and not kept.
  - As `app_runtime` through its own connection, read-only: `current_user` `app_runtime`, the enabled-row query succeeds (0 rows).
- Not done: running the app against the shared database. Kiro's safety check blocked a local server with the shared runtime connection; the admin flow was checked on a local database instead.

Final check on a local migrated database (`main` built, `next start`, Playwright MCP, signed-in admin):

| Step | Result |
|---|---|
| Admin section before adding | "追加した背景はまだありません。" |
| Add a 2.4 MB PNG | "背景を追加しました。いまは無効です。", state 無効 |
| While disabled | 0 of 30 page picks; public route 404; preview behind the words shown |
| Enable | state 有効; 60 picks: the added id 12 times, built-in 6 to 13 times; public route 200 `image/webp`, `no-cache`, `nosniff`, ETag; same ETag 304 |
| Disable | 0 of 30 picks; public route 404 even with the ETag |
| Delete (confirmation accepted) | list empty again; public route and admin preview 404 |
| Post screen (SB-15) | おまかせ and the 6 post backgrounds, unchanged |

Not verified: the hosted deployment (not deployed).

## 2026-11-16: 言の葉のしおり fade, readings (ruby) and content files

Three user requests, each delivered as one PR through the normal cycle: spec, implementation, `elseglow-reviewer`, Codex, CI `validate` and `merge-pr.mjs`.

| PR | What | Review rounds | Merged |
|---|---|---|---|
| #29 | Fade in on display; fade out before the next word. Spec `.kiro/specs/shiori-backgrounds/tasks.md` part 3 | CHANGES_REQUESTED on 14f5397 (a pending navigation that was not cancelled; no recovery if the next page never arrived), fixed; delta APPROVED on 228a141 | 1db0662 (head 228a141) |
| #30 | Readings as `segments: [{ text, reading? }]` with `<ruby>`/`<rt>`. Spec `.kiro/specs/shiori-ruby/tasks.md`; ADR-003 "追記：ルビ" | CHANGES_REQUESTED on 53854f3 (入 in しみ入蝉 must read いる), fixed; delta APPROVED on db2e4dc; after the user's reading decisions, delta APPROVED on f22793c | 021eb96 (head f22793c) |
| #31 | Entries moved from code to `content/shiori/approved.json`; `candidates.json` never read by the app. Spec `.kiro/specs/shiori-content/tasks.md`; ADR-003 "追記：コンテンツ管理" | APPROVED on b5d9f66 with minor points, fixed; delta APPROVED on aa9219b | 63d9d11 (head aa9219b) |

Codex completed with no findings on each merged head (228a141, f22793c, aa9219b), and CI `validate` passed on each, read from the `codex-review-state:v1` comments and the check runs on GitHub on 2026-11-16.

User approvals:
- PR #30 readings:
  - The user decided 本性 ほんしょう, kept 紫水晶 むらさきずいしょう, chose modern kana for classical texts, and added readings to the era names ("日本語の漢字すべてにルビ").
  - The user then approved the final readings for head f22793c. The approval is recorded as a PR comment, and the final readings table is posted on the PR.
- PR #31: the content is unchanged. The parsed `approved.json` is deep-equal to `SHIORI_ENTRIES` on 021eb96, so no new content approval was needed.
- 2026-11-16: no approval-path change for `approved.json` for now. Adding or changing a published entry still needs the user's explicit approval of the PR's current head (ADR-003 5.5).

Verification:

| What | Result | How it was verified |
|---|---|---|
| Fade timing (#29, production build) | The words fade in over 0.7 s; the background fades in once its image has loaded. "Another" fades out over 0.45 s, and the next word arrives at about 0.54 s | Opacity sampled each animation frame (Playwright MCP) |
| Fade edge cases (#29) | Ctrl-click opens a new tab without a fade. With reduced motion: no animation and a 79 ms switch. Another link or Back during the fade-out wins. With the next request blocked, the page recovers after about 8.5 s | Playwright MCP |
| Readings cross-check (#30) | kuromoji (IPADIC, outside the project): 162 readings, 20 different. 18 were analyser misses; the other 2 were choices left to the user | Script output, `.kiro/workflow-output/kuromoji-check.txt` |
| Readings by hand (#30) | `elseglow-reviewer` read all 162 and found one error (入), which was fixed | Review report on PR #30 |
| Ruby layout (#30) | Across all 15 entries in ja and en, with the original open, no reading touches the line above (smallest gap 4 px); no horizontal overflow at 375 px | DOM boxes measured with Playwright MCP |
| Content guard (#31) | The guard test fails for a direct import of `candidates.json`, a joined path to it, and a joined path to the content directory. The formatter refuses a duplicate id and leaves the file unchanged | Mutation scripts; each file restored and `git diff` clean |
| Scale (#31) | With 1,000 synthetic entries: file 1.7 MB; load and validation 246 ms (159 ms with 15); `tsc` 4.4 s (3.2 s with 15) | Script output; original restored |
| Production build (#31) | 90 requests: all 15 entries, ruby in all 90, 5 backgrounds; no content string in `.next/static` | `curl` and `grep` |

| Check | Command | Result |
|---|---|---|
| Unit | `npm test` | #29: 22 files, 282 passed. #30: 23 files, 324 passed. #31: 24 files, 331 passed |
| Integration | `TEST_DATABASE_URL=postgres://postgres:postgres@127.0.0.1:54329/postgres npm run test:integration` | 17 files, 250 passed locally on the first commit of #29 and of #31. Not rerun locally on later heads or on #30, which changed no DB code; CI `validate` ran the integration suite on every head |
| Types / lint / build | `npm run typecheck`, `npx eslint src db tests scripts`, `npm run build` | exit 0 / clean / succeeded on each head |

Housekeeping:
- The owner connection file used for migration 0008 was deleted on 2026-11-16 with the user's consent.
- A local development database `elseglow_dev` on the disposable test container and a gitignored `.env.local` were set up so that `npm run dev` starts. Nothing shared was touched.

Not done: deployment (held by the user).

## 2026-11-17: demo seed posts (`feat/db-demo-seed`)

Used: `elseglow-builder` conventions (steering `architecture.md`, `coding-standards.md`, `workflow.md`), `elseglow-reviewer` for the independent review.
Produced: `db/seeds/demo-posts.json` (8 posts, 4 ja and 4 en, all 6 backgrounds), `db/seed-demo.ts`, `db/seed-demo-cli.ts`, `npm run db:seed-demo`, `tests/integration/seed-demo.test.ts`, `docs/database.md` "Demo seed".

| Check | Command | Result |
|---|---|---|
| Seed integration | `TEST_DATABASE_URL=… npx vitest run --project integration tests/integration/seed-demo.test.ts` | 6 passed |
| Integration (full) | `TEST_DATABASE_URL=postgres://postgres:postgres@127.0.0.1:54329/postgres npx vitest run --project integration` | 18 files, 256 passed |
| Unit / types / lint | `npm test`, `npm run typecheck`, `npx eslint src db tests scripts` | 26 files, 375 passed / exit 0 / clean |
| CLI on local `elseglow_dev` | `npm run db:seed-demo` twice with `MODERATION_PROVIDER=local-fake` | Run 1: 8 created, published. Run 2: 8 existing, nothing added. Missing env: usage, exit 1 |

Not done: seeding the shared Supabase project (Human Gate, waits for the user).

## 2026-11-17: seed CLI requires Gemini (`fix/db-seed-require-gemini`)

Used: `elseglow-reviewer` (delta review). Produced: `seedProviderFromEnv` in `db/seed-demo.ts`, called by `db/seed-demo-cli.ts` before it connects; `docs/database.md` "Demo seed" updated. The app's `providerFromEnv` and the post and review services are unchanged.

| Check | Command | Result |
|---|---|---|
| Seed tests | `TEST_DATABASE_URL=… npx vitest run --project integration tests/integration/seed-demo.test.ts` | 12 passed |
| CLI refusals on local `elseglow_dev` | `.kiro/workflow-output/check-seed-guard.sh` | unset, `local-fake`, `other`, gemini without key: exit 1 before connecting; gemini with key reaches the connection. Rows 8 before and after |
| Types / lint | `npm run typecheck`, `npx eslint db tests` | exit 0 / clean |

## 2026-11-18: way back from 言の葉のしおり (`fix/shiori-back-to-feed`)

Found with Playwright MCP on https://elseglow.vercel.app/shiori (logged out): the top bar offers only 言の葉のしおり and sign-in, and the brand is not a link, so there is no way back to the posts. Signed in, the bottom navigation already had 読む.
Change: on the しおり screen the top-bar link in the same place and style leads to `/` (`navBackToFeed`: 投稿を読む / Read posts). Other screens unchanged.

| Check | How | Result |
|---|---|---|
| Logged out, production build on localhost | Playwright MCP | feed → しおり → 投稿を読む → `/`; also after "ほかの言葉にふれる"; English shows "Read posts" |
| Signed in (local dev account) | Playwright MCP | bottom nav 読む → `/`; top link → `/`; Back returns to `/shiori` |
| Unit / types / lint / build | `npm test`, `npm run typecheck`, `npx eslint src`, `npm run build` | passed / exit 0 / clean / succeeded |

## 2026-11-18: navigation name 日々の灯り / Everyday Lights (`fix/nav-everyday-lights`)

User decision: the way to the public feed is named 日々の灯り (en: Everyday Lights), in the bottom tab (was 読む / Read) and in the しおり top-bar link (was 投稿を読む / Read posts, PR #43). One catalog key (`navFeed`) for both. ADR-003 gains "追記：導線の名称".

| Check | How | Result |
|---|---|---|
| Labels and transitions | Playwright MCP, local production build | ja/en, logged out and signed in: しおり → 日々の灯り (top bar or bottom tab) → `/` |
| Width | Playwright MCP, 320 and 360 px | 3-item tab bar (users) fits on one line in ja and en. 4-item admin bar in English at 360 px wraps "Everyday Lights" and "My posts" onto two lines; no horizontal overflow; unchanged layout |
| Unit / types / lint / build | `npm test`, `npm run typecheck`, `npx eslint src`, `npm run build` | passed / exit 0 / clean / succeeded |

## 2026-11-18: sample posts in 日々の灯り (`feat/feed-sample-posts`)

User decision: the 8 demo texts are static samples, distinct from user posts; no account, no auth change, no automatic DB writes. Produced: `content/samples/everyday-lights.json` (moved from `db/seeds/demo-posts.json`, plus the other-language text), `src/shared/posts/samples.ts`, `FeedViewer` shows them only while no post is published, labelled, without thank-you or report.

| Check | How | Result |
|---|---|---|
| Display | Playwright MCP, local production build on an empty migrated DB | ja and en: 8 different samples in random order, then round again; 6 backgrounds; other-language samples show the translation label; sample note on each; no thank-you/report buttons |
| Unit | `npm test` | 27 files, 377 passed (new `samples.test.ts`) |
| Seed | `TEST_DATABASE_URL=… npx vitest run --project integration tests/integration/seed-demo.test.ts` | 12 passed (reads the moved file) |
| Types / lint / build | `npm run typecheck`, `npx eslint src db tests`, `npm run build` | exit 0 / clean / succeeded |

Codex round 1 on PR #45 (2 findings, both fixed): a sample's translation is now derived from the current locale (a language switch keeps client state), and the samples are always passed to the feed so they appear when the last published post disappears during a session. Playwright MCP, local production build: one published post shown alone without the sample note; after unpublishing it, "next" shows the samples; switching ja → en on a Japanese sample shows the English text with "Translated from Japanese", and "Show original" returns the Japanese.

## 2026-11-18: fade in/out in 日々の灯り (`feat/feed-fade`)

User request: 日々の灯り shows and switches posts with the same fade as 言の葉のしおり. `FeedViewer` wraps the current post (card, labels, actions) in a stage keyed by the post: it fades in on display; "next" fades it out (`SHIORI_FADE_OUT_MS`), then shows the next one, which fades in. The button is disabled during the fade. Reduced motion: no animation, immediate switch. Same Tailwind animations as しおり (`animate-shiori-fade-in/out`).

| Check | How | Result |
|---|---|---|
| Timing | Playwright MCP, opacity sampled every ~100 ms on a local production build | Load: 0 → 0.94 by 800 ms. Next: 1.00 → 0.12 at ~490 ms (button off), next post from ~600 ms, 1.00 at ~1.27 s |
| Double click | Playwright MCP | Advances one post |
| Reduced motion | Playwright MCP (`reducedMotion: reduce`) | `animation-name: none`, switches at once |
| Unit / types / lint / build | `npm test`, `npm run typecheck`, `npx eslint src`, `npm run build` | 27 files, 377 passed / exit 0 / clean / succeeded |

## 2026-11-19: web-ui-verification power (PR #47) and Playwright deduplication (`chore/dedupe-playwright-builder`)

Kiro features used: a custom power in Agent Plugins format (`powers/web-ui-verification/`: `plugin.json`, a bundled skill, a pinned Playwright MCP in `mcp.json`), installed by the user through the Powers panel (Import power from a folder); a workspace `.kiro/settings/mcp.json` that disables the user-level `playwright` server for this repository only; the custom agent field `includePowers` in `elseglow-builder` (it exposes every IDE-installed power, so a power is reviewed before it is installed).

| Check | How | Result |
|---|---|---|
| Pinned server and tool list | `@playwright/mcp@0.0.85` started with the power's flags; MCP `tools/list` | 25 tools, including every tool the skill names (`browser_find`, `browser_run_code_unsafe` present) |
| Which setting exposes which tools | Temporary probe agents (not committed), run as one-step workflows | `tools: [read]` only: no browser tools. `includePowers: true`: only `plugin::web-ui-verification::tool::playwright::*`. `@playwright` + `includeMcpJson`: only `tool::playwright::*`. Both: duplicated |
| Builder after the change, before the workspace override | `elseglow-builder`, verification prompt | Power skill loaded; power browser tools opened `https://elseglow.vercel.app` read-only (title "Elseglow"); plain `tool::playwright::*` still visible through `includeMcpJson` |
| Builder after the workspace override | `elseglow-builder`, verification prompt | Plain `tool::playwright::*` absent; skill loaded; production opened read-only with the power's tools (title "Elseglow", 0 console errors); no click, typing or sign-in |
| context7 after the workspace override | `elseglow-builder`, `tool::context7::resolve-library-id` for `next.js` | Works; first id `/vercel/next.js` |
| Shell rule copies unchanged | `npx vitest run scripts/workflow/permissions.test.mjs` | 1 file, 9 passed |
| Reviews of PR #47 | `elseglow-reviewer` (review, delta review, final), Codex | CHANGES REQUESTED, then APPROVED, APPROVED; Codex no findings; merged by `merge-pr.mjs` at `71174e1` |

## 2026-11-19: Context7 power and selective UI captures (`chore/context7-power-selective-capture`)

Kiro features used: the official Context7 power (`kiro-recommended`, POWER.md format; its server is registered by Kiro as `power-context7-context7` with the same public URL and no credentials); the workspace `.kiro/settings/mcp.json`, now also disabling the user-level `context7` server for this repository only (edited by the user); `includePowers` in `elseglow-builder`, which now lists no MCP server in `tools`; web-ui-verification skill 1.1.0 with a capture plan per purpose.

| Check | How | Result |
|---|---|---|
| Narrowing parameters exist | `@playwright/mcp@0.0.85` MCP `tools/list` | `browser_console_messages` `level`; `browser_network_requests` `filter`, `static`; `browser_snapshot` `target`, `depth`, `filename`; `browser_take_screenshot` `target`, `fullPage`; `browser_find` `text`, `regex`, `maxResults` |
| What `browser_navigate` returns | MCP `tools/call` against production, headless | URL, title and a link to a saved snapshot file (254 characters); no inline snapshot, so no extra snapshot is needed to confirm a load |
| Builder after removing `@context7`, before the override | `elseglow-builder`, verification prompt | Power Context7 works; plain `tool::context7::*` still present through `includeMcpJson` |
| Builder after the override | `elseglow-builder`, verification prompt | Plain `tool::context7::*` and `tool::playwright::*` absent. Power `resolve-library-id` (`next.js`) gave `/vercel/next.js`; one `query-docs` returned the `cacheComponents` docs |
| Selective capture on production | `elseglow-builder` with the skill, read-only | 3 browser calls (navigate, `browser_find` "Elseglow", console at `error`): brand found in the banner with ひと灯り and the subtitle, 0 errors; no screenshot, no full snapshot, no click or typing |

## 2026-11-19: where web-ui-verification captures are saved (`chore/ui-verification-output-location`)

User request: use a workspace-path variable if the official specs offer one; otherwise document the real location, without machine-specific absolute paths; document versioning and how to refresh the installed power.

| Check | How | Result |
|---|---|---|
| Workspace variable in Kiro MCP config | kiro.dev "MCP configuration" | Only `${VAR}` for approved environment variables; no workspace variable |
| Placeholders in Agent Plugins 1.0 | spec §7.2.1, §9.2 | Only `${PLUGIN_ROOT}` and `${PLUGIN_DATA}`; any other expansion is forbidden; omitted `cwd` means the plugin root |
| Actual save location | `elseglow-builder`, power tools on production read-only: navigate, screenshot and console with `filename: ".kiro/workflow-output/ui-verification/..."` | All three files in `~/.kiro/powers/installed/web-ui-verification/.kiro/workflow-output/ui-verification/`; none in the workspace. The probe files were deleted afterwards |
| Captures after uninstall and reimport (user, Powers panel) | Listed `~/.kiro/powers/installed/web-ui-verification/` and compared it with `powers/web-ui-verification/` | Power files replaced by 1.2.0 and identical to the repository; `.kiro/workflow-output/ui-verification/` still held 7 earlier snapshots. The builder then loaded skill 1.2.0, saw only power browser tools and checked production read-only in 3 calls, which added 1 snapshot. These 8 snapshots (7 earlier plus that 1) were then deleted with the user's consent |

## 2026-11-19: Pre and Post Compaction hooks (`chore/compaction-hooks`)
User request: keep goal, progress, open questions and pending approvals through context compaction, and avoid re-reading afterwards, with command hooks and no state system of our own.
Kiro features used: hook triggers `PreCompact` and `PostCompact` in `.kiro/hooks/compaction-context.json` (kiro.dev "Hook types" and changelog IDE 1.4.121). Installed IDE: 1.4.215 (from `~/.kiro/logs`), above the 1.4.121 minimum.
Design: one command, `scripts/workflow/compaction-context.mjs pre|post`, reads only local git state and the names of the 5 newest files (no commit subjects; each git call has a 1.5 s limit) in `.kiro/workflow-output/`, writes under 2,800 characters to stdout and always exits 0, so it never cancels a compaction (exit 2 would). Pre output is guidance for the summarizer (what to keep). Post output adds current facts and a pointer to Memory. Both repeat that a recorded approval is a claim, not permission, and name `merge-pr.mjs` as the check. No network call, no stdin read, no file written, no model call. The script is under `scripts/workflow/`, so it is on the approval path.
| Check | How | Result |
|---|---|---|
| Unit | `npx vitest run --project unit scripts/workflow/compaction-context.test.mjs` | 15 passed: summarizer guidance, size cap, at most 8 listed paths, porcelain parsing, no "clean" claim when git status fails, Human Gate text in both phases, exit 0 for a bad phase, hook JSON matches the script |
| Command | `node.exe scripts/workflow/compaction-context.mjs pre` and `post` | printed guidance and facts (pre 1,452 characters), exit 0 |
| Kiro review | `elseglow-reviewer` on 8180685 | APPROVED with 4 MINOR findings, all fixed: shorter git timeouts so the 15 s hook limit is never reached, `process.exitCode` instead of `process.exit`, no commit subjects and facts labelled as data, clearer `merge-pr.mjs` wording. A manual run also showed the first changed path losing its first letter (`trim()` removed the porcelain status space); fixed with a test |
| Kiro delta review | `elseglow-reviewer` on 3b545b6 | APPROVED; 4 findings resolved. Its new MINOR note (a failed `git status` printed "Working tree: clean") was fixed: the tree is reported as unknown, and outside a repository the branch is `(unknown)`, checked by running the command in an empty temporary folder (exit 0) |
Not verified: a live compaction in the IDE. Compaction is automatic near the context limit and cannot be forced from a session, so the hook firing and the output reaching the summarizer are unconfirmed until one occurs.

## 2026-11-19: context split and workflow choice (`chore/context-harness-alignment`)
User request: after PR #52, align Powers, Skills, Memory and the compaction hooks with steering, `AGENTS.md` and workflows, to reduce always-loaded context, remove duplicated instructions and start a workflow that fits the size of the work, keeping Human Gates and permissions.
Kiro features used: steering inclusion mode `auto` (kiro.dev "Steering"); agent `resources` (`file://.kiro/steering/*.md`) for the builder and reviewer; Kiro Memory; the compaction hooks from PR #52.
Changes:
- The "Delivery cycle" section moved unchanged from `workflow.md` to `.kiro/steering/delivery-cycle.md` (`inclusion: auto`). Always-loaded text in a normal session (`AGENTS.md` and the always steering files): 46667 to 41418 bytes. An `auto` file is not preloaded through an agent's `resources` glob (the reviewer reported it only as an on-demand resource), so both agent prompts now say to read `delivery-cycle.md` before PR or review work.
- `workflow.md` gained a short table for choosing a form by work size (delivery workflow for Implementation Plan steps only, `bundled://investigate`, `agent://elseglow-reviewer`, by hand), the reviewer verdict-line requirement, and how Memory and the compaction hooks are used. Workflows change no Human Gate or permission.
- References to the moved sections updated in `AGENTS.md`, `elseglow-builder.md`, `permissions.workspace.yaml` (comments only) and `merge-gate.mjs` (comment only). No rule, gate, policy or permission line changed.
| Check | How | Result |
|---|---|---|
| Auto file on demand in the IDE | `load_resource steering::delivery-cycle` in the main session | the moved section was returned in full; it is offered as an on-demand resource, not preloaded |
| Agent `resources` and an auto file | `elseglow-reviewer` review of d8943cf, asked what it had loaded | `delivery-cycle.md` was not in its loaded context, only in its on-demand catalogue. Kiro review: CHANGES REQUESTED (M1 this, M2 the recipe row also named non-plan features, which the recipe cannot run). Fixed: both agent prompts say to read the file before PR or review work, the recipe row is limited to steps A–F |
| Structure test | `npx vitest run --project unit scripts/workflow/steering.test.mjs` | 18 passed (agent prompts name the file, stale references in agents, recipe and skills, recipe row) |
| Mutation | old `AGENTS.md` reference and `inclusion: always` restored; separately the reviewer's "not preloaded" sentence removed | 3 failed; 1 failed (both restored afterwards) |
| Unit / lint | `npm test`, `npx eslint scripts` | 29 files, 410 passed / clean |

## 2026-11-20: admin authorization before input validation

Kiro features used: none beyond the project steering and the delivery rules (no Kiro review recorded yet for this change).
Changes: the four admin routes that read a body (`posts/[id]/decision`, `reports/[id]/resolution`, `settings` PUT, `rules` POST) call `requireAdmin` right after `requestActor`, as the shiori routes already do. The service-level `requireAdmin` stays.

| Check | How | Result |
|---|---|---|
| New test AZ-01 | `npx vitest run --project integration tests/integration/interactions-api.test.ts` with the route change stashed | failed: `POST /api/admin/posts/not-a-uuid/decision: expected 404 to be 403` |
| Same test with the change | `npx vitest run --project integration` on interactions-api, interactions-service, moderation-api, translation | 4 files, 37 passed |
| Typecheck / lint | `npm run typecheck`, `npm run lint` | no errors |

## 2026-11-20: account screens and bottom navigation (`fix/account-nav-ux`)

Kiro features used: none beyond the project steering and the delivery rules. No Kiro independent review has been run for this change yet.
Changes (e840fce): English and clearer account screens (`account-panel.tsx`, `messages.ts`); the bottom navigation stays inside the column with safe-area support (`shell.tsx`, `layout.tsx`).

| Check | How | Result |
|---|---|---|
| Admin navigation at 320, 375 and 1280 px, English and Japanese | Edge headless driven over CDP against a local dev server and the local test Postgres (127.0.0.1:54329, `elseglow_dev`, never the shared database); measured `scrollWidth`/`clientWidth` and each item's bounding box; viewed 320 px screenshots | No horizontal scroll, navigation and all four items inside the column, no overlap, no clipped text at any size. At 320 px (en and ja) and 375 px (en) one label wraps to two lines (`Everyday Lights`; `わたしの投稿` breaks mid-word at 320 px); at 1280 px and 375 px (ja) nothing wraps |
| Account screen in English, signed out and signed in, 320, 375 and 1280 px | same method, body text scanned for Japanese | All copy is English; the only Japanese is the language switch and the brand subtitle (outside this diff). No horizontal scroll |
| Account screen in Japanese | same method | Japanese copy, no horizontal scroll |
| English error display | 320 px, submitted the create form with two different passphrases (no network call) | The alert read "The two passphrases do not match."; other error messages were not triggered |
| Lint | `npx eslint` after the checks | exit 0 |

User decision: the language switch label "日本語" and the brand subtitle "ひと灯り" shown on English screens follow the existing design and are not treated as missing translations.

Not verified (the user checks after the merge): iOS device safe-area rendering and the on-screen keyboard. Also not verified: every English error message individually. Observed outside this diff: at 320 px the header's language button wraps to two lines. The development server's issue badge overlaps the navigation in screenshots (development only).

Update (2026-11-20): `elseglow-reviewer` reviewed 6f57dd4 and returned APPROVED (no blockers; 4 MINOR findings on this evidence and on loading states). Codex Code Review: no findings. Merged as #56 (79da5a0) through `merge-pr.mjs`. The two evidence MINOR findings above (e840fce reference, "no Kiro review yet") are corrected by this note.

## 2026-11-20 to 2026-12-02: user experience, samples and lights (#57-#63)

Kiro features used in every PR below:
- Kiro IDE session as the builder, following the project steering (`project.md`, `architecture.md`, `coding-standards.md`, `workflow.md`, and `delivery-cycle.md` loaded on demand).
- `agent://elseglow-reviewer` as the independent read-only reviewer. Its verdict was recorded with `scripts/workflow/pr-thread.mjs kiro-verdict`.
- The delivery scripts `push-branch.mjs` and `merge-pr.mjs` (the merge gate).
- Codex Code Review and the CI check `validate` on GitHub.

Browser checks: for #56 the builder session used the Playwright MCP of the web-ui-verification power for the before and after captures (account screen at 390 and 1280 px; files `before-account-*` and `after-account-*` in the power's `.kiro/workflow-output/ui-verification/`), and the additional checks recorded in the #56 entry above used headless Edge over CDP. In #57-#63 the Playwright MCP was not connected, so every browser check used headless Edge driven over CDP from scripts under `.kiro/workflow-output/` (not committed). All of them ran against a local dev server and the disposable local PostgreSQL (127.0.0.1:54329), never the shared or production database.

| PR (merged) | Change | Verification | Kiro review |
|---|---|---|---|
| #57 (2026-11-21, cb3ca99) | Samples always mixed into the random feed; schema checks appended samples (language of body and translation) | `npm test` 412 passed; seed integration test 12 passed; local render with one published post plus 8 samples | Pass 1 CHANGES_REQUESTED (the seed test capped entries at 10); fixed; delta APPROVED |
| #58 (2026-11-21, 473b4f0) | 50 samples from the user appended (58 total, 29 ja / 29 en) | Sample unit tests 16 passed; first CI failed on the seed test (it expected every post in one 10-post batch), test corrected, seed integration test 12 passed | APPROVED (6 translation-fidelity MINOR); delta APPROVED |
| #59 (2026-11-21, 39bc98d) | 12 sample texts reworded (fidelity, purpose fit), delegated by the user | Sample unit tests 16 passed | APPROVED (nuance MINOR only) |
| #60 (2026-11-22, ad34f58) | Account guidance, passphrase show/hide, backup self-check note, return to the post after sign-in (`/?read=<id>`, validated), reading pause, thank-you light, sample note | `npm test` 425 passed; `posts-db` integration 35 passed; 23 browser checks at 390 px | APPROVED (4 MINOR) |
| #61 (2026-11-22, e2b0c01) | Review source tags (AI decision / AI estimate / moderator / format), public `/rules` from the active rule version, read-only `/guide`, wording for unfinished reviews | `npm test` 425 passed; `rules` and `moderation-service` integration 32 passed (incl. no configured provider stays reviewing); 31 browser checks at 320 px with the AI provider unset | APPROVED (2 MINOR) |
| #62 (2026-11-23, c38ab12) | Post card typography per language, replaceable thank-you light slot (`THANKS_GLOW_ASSET`, null), state texts, guide group semantics | Text contrast measured on all 6 backgrounds (12.6:1 or more) before the change; `npm test` 425 passed; 19 browser checks; missing-asset fallback checked with an uncommitted edit | APPROVED (MINOR only) |
| #63 (2026-12-02, bd29847) | Three SVG/CSS lights: thanks drop (204 only), post delivered (accepted reviewing/held/published only), ambient breathing loop | `npm test` 426 passed; `npm run build` succeeded; 17 browser checks (triggers, reduced motion, seamless loop keyframes, no layout shift); captures viewed | APPROVED (1 MINOR: the light SVGs extend past their zones) |

Records on GitHub, checked on 2026-12-02 with `gh pr view <N> --json mergeCommit,mergedAt` and `gh pr view <N> --json comments`: every PR #56-#63 is merged with the merge commit and date in the table, has a `kiro-review:v1 ... verdict=APPROVED` comment for its final head (#56 6f57dd4, #57 25fd96d, #58 7016d24 and 24c1951, #59 241eb3f, #60 9ae6384, #61 b7bcda2, #62 053e405, #63 36c393a), and a Codex summary with `has_any_findings: false`. The test and browser counts are in each PR description: [#57](https://github.com/crauly/elseglow/pull/57), [#58](https://github.com/crauly/elseglow/pull/58), [#59](https://github.com/crauly/elseglow/pull/59), [#60](https://github.com/crauly/elseglow/pull/60), [#61](https://github.com/crauly/elseglow/pull/61), [#62](https://github.com/crauly/elseglow/pull/62), [#63](https://github.com/crauly/elseglow/pull/63).

Also checked without a PR: horizontal overflow on 6 pages at 320, 360, 390, 768 and 1280 px, in ja and en, logged out, as a user and as an admin (180 combinations, no overflow; bottom navigation inside the column).

Not verified: real iOS and Android devices (safe area, on-screen keyboard, animation rendering); the production deployment's provider settings and first moderator (operator accounts, outside the repository).

## License for the Kiroween submission (2026-12-05)

User request: add an OSI license so the repository meets the Kiroween requirement and GitHub shows it in the About box. The user left the choice to the agent; MIT was chosen (permissive, OSI approved, recognized by GitHub). `LICENSE` holds the standard MIT text, and the README states that the license covers the source code only. Checked: `npm test` 426 passed. After the merge, the About box is checked with `gh repo view crauly/elseglow --json licenseInfo`.
