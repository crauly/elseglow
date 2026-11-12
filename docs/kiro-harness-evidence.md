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

### Not verified

- Steering, skills and agents being loaded by the IDE after a reload.
- Reviewer write/shell denial at run time.
- Whether the agent permission globs match Windows paths as intended.
