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

### Not verified

- Steering, skills and agents being loaded by the IDE after a reload.
- Reviewer write/shell denial at run time.
- Whether the agent permission globs match Windows paths as intended.
