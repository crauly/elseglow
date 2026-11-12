---
inclusion: always
---
# Elseglow: product requirements and source of truth

This file points to the approved specification and records only decisions stated in it. It is not a new specification. When it disagrees with the sources below, the sources win; report the discrepancy instead of resolving it yourself.

## Sources and precedence

| Priority | Source | Local path | Notes |
|---|---|---|---|
| 1 | START HERE v2.0 (2026-11-12) | `docs/Elseglow_設計正本.md`, Part 1 | Entry point. Overrides older scope, brand and language decisions. |
| 2 | Design SSOT: PRD AC01–AC13, ADR-001/002, Architecture v0.1–v0.3, Technical Design v0.1–v0.6, Implementation Plan v1.0, later dated decisions | `docs/Elseglow_設計正本.md`, Part 2 | Append-only log. A later dated section overrides an earlier one. The opening sections ("PRD in progress", "auth undecided", "architecture not started") are historical snapshots. |
| 3 | UI Design Pack, adopted icon, 6 backgrounds | `kiroween_kiro_handoff_v1/` + `asset-manifest.json` | Visual reference and asset SSOT. |
| 4 | `kiroween_kiro_handoff_v1/README-KIRO.md` | | Written before the brand and the ja/en scope were final. Reference only; do not promote its wording to requirements. |
| 5 | Older options, image mocks | `kiroween_kiro_handoff_v1/references/` | Dummy text and numbers in mocks (500 characters, dates, like counts, other icons, tabs, bell) are not spec. |

All sources are files in this repository. Kiro development needs no access to Notion, Google Drive or Google Docs; do not request or follow such links. Places where an external link was removed are marked "（外部参照削除）" in the design doc; the content needed for design is in the repository.

Mentions of "Vault", "Google Doc", "Drive" or "Notion" in the design log are history. They do not name a source to consult.

Read the relevant design section before implementing or reviewing a feature. Quote the section heading when you rely on it.

## Product

- Brand: **Elseglow** is the main heading in every UI language. Below it, smaller: **ひと灯り** (reading: ひとあかり). English subtitle: **A little light can brighten someone's heart.** The three-line hierarchy is for main brand placements only, not every screen.
- Purpose: read short anonymous posts about small joys, discoveries and gratitude by chance, and optionally send a fixed, gentle thank-you. It is not a place to ask for advice or help with problems.
- Core principle: collect as little personal data as possible so stolen data is worth little. Never claim "zero personal data", "cannot leak" or "fully anonymous".
- Delivery: mobile-first responsive web app. Hackathon: Kiroween 2026.

## Acceptance criteria (PRD AC01–AC13, approved 2026-11-11)

Short form. The full wording is in the design SSOT under "Kiro引渡し用：PRD受け入れ条件" and "第2工程PRD完了承認".

- AC01 Reading needs no login. Only published posts are shown. No author, profile, posting time or public reaction count.
- AC02 Discovery is random ("chance encounter") over all published posts, including old ones. No popularity or newest-first as the main path.
- AC03 Posting, fixed thank-you, reporting and own-post management require login. No public profile.
- AC04 Post limit: 30 points by default, admin-configurable, remaining amount shown while typing. Per-language point conversion is a design item.
- AC05 Emoji and kaomoji are detected before publishing. Input is kept, never auto-deleted, and a gentle rewrite request is shown. Normal punctuation and language-specific marks are allowed.
- AC06 Pre-publication review against explicit prohibitions and product-purpose fit, with three outcomes: publish / reject / hold. Hold is never published and goes to an admin. Approved criteria ("第2工程PRD完了承認"):
  - Prohibited: attacks, discrimination, violence, explicit sexual content, ads, solicitation (including religious), disclosure of personal information, external links. Emoji/kaomoji and the length limit apply as well.
  - Purpose fit: short posts sharing small joys, discoveries, realizations. Posts seeking advice or help with problems are off-purpose. Sad or anxious words alone are not grounds for rejection; context decides.
  - When the AI cannot decide, hold for an admin. Rules are strict, explanations are kind.
  - The operator owns the versioned rules; the AI applies them and does not invent rules.
- AC07 On rejection: explain the criterion (certain vs. presumed), keep the original text, allow revision and re-review, and allow an appeal to an admin.
- AC08 Retries or double clicks of one submission create one post. The same text submitted again in a separate operation is not rejected.
- AC09 Only the owner sees body, time and status history, and can delete. No editing after publication. No automatic expiry.
- AC10 Logged-in users send fixed thank-yous only (no free text): predefined positive phrases or a wordless "届いたよ". Default limit: 1 per user per post, cumulative, no reset, admin-configurable; existing history is kept. At the limit, nothing is added and a gentle message is shown (wording decided at UI design). Only the author sees them, batched, with no push and no public metric.
- AC11 Logged-in users report with a selected reason. A report alone never unpublishes; an admin decides.
- AC12 Out of scope: follow, DM, free-text public comments, rankings, image/video posts, external links, ads, in-app payment or donations, native apps.
- AC13 Tone: purpose is sharing small joys and discoveries. Rules are shown in onboarding and terms. Every explanation is polite and calm and addresses the content, not the person.

### Added by START HERE v2.0: ja/en only

- UI languages: Japanese and English only. Do not offer other languages in menus.
- Posts are stored in the author's language as the original. Readers of the other language see a natural ja⇄en translation. The original is always viewable, and the UI states whether the text is translated or original.
- Translation adds no emotion or facts absent from the original and keeps feeling, ambiguity and voice.
- The single original post owns status, deletion and review. A translation never appears as a separate post. Translations are reused per target language and original version. On failure, show the original and state its language. After deletion, no translation is shown.
- es/fr/it are post-submission candidates; zh/ko/de are out of scope.
- Translation engine and billing: ask before connecting a production API.

## UI and assets

- Logged-out screens: no bottom tab bar, no floating post button. Login and sign-up are reached from the top or where contextually needed.
- Public feed: no author, time, thank-you count, ranking or "new" tab.
- Backgrounds: 6 fixed PNGs, `bg-sakura`, `bg-morning`, `bg-sunlight`, `bg-fresh-green`, `bg-blue-sky`, `bg-evening`. The author chooses one; if none is chosen the app picks one. Only `posts.background_id` is stored. Position hints are in `asset-manifest.json` (`bg-morning`: `68% center`).
- App icon "やさしいつながり": the SSOT is `kiroween_kiro_handoff_v1/assets/app-icon/approved-original-reference.png`. Use the provided crop and mechanically resized PNGs. Do not redraw, vectorize, recolor or replace it.
- Never regenerate or edit the provided images. Adjust only placement, cropping and readability (for example a translucent text backing).
- `CHECKSUMS.sha256` verifies the asset package.

## Human gates (always ask first)

- Production AI moderation or translation API connection, billing setup, cost limits.
- Deployment, publishing, hackathon submission, external account changes.
- Pushing to `main`, force-push, branch deletion, destructive data operations. Merging a regular development PR is pre-authorized when the merge gate passes (`AGENTS.md` merge policy); PRs touching the approval path need the user.
- Any change to PRD meaning, approved ADRs, approval boundaries or the original design assets.
- AI output is never administrator approval.

## Open items in the design (do not decide silently)

Settle these during implementation by proposing an option with reasons, or ask when a gate above applies:

- AI moderation provider. Candidates in TD v0.6: OpenAI GPT-5.6 Luna first, Gemini 3.1 Flash-Lite for comparison. Not contracted; re-check model names and prices when starting.
- Translation engine and billing: no candidate in the design. Ask before connecting a production API (START HERE v2.0).
- Exact GRANT SQL for `app_runtime`, connection driver and pooler compatibility.
- PBKDF2 iteration count: version-fixed floor plus on-device timing.
- Whether an appeal (`rejected`→`held`) and a revision may run concurrently. TD v0.5 candidate A proposes "not concurrent" for the MVP but is not decided.
- Retention of minimal records after deletion; Supabase backup retention.
- Per-language point conversion; emoji and kaomoji detection patterns.
- Wording of thank-you options, report reasons, onboarding rules and terms.
- Initial admin provisioning: the procedure is defined in TD v0.6 B and is built in step B (START HERE, Implementation Plan v1.0). Running it against a production database is part of publishing and needs the user.
- Translation cache storage and engine version key.
- The signing domain tag in TD v0.3 is `kiroween-auth-v1` (written before the brand was chosen). Keep it unless the user changes it.

## Hackathon conditions (START HERE v2.0, official rules)

New development during the submission period (from 2026-10-30; deadline 2026-12-04 14:00 PST = 2026-12-05 07:00 JST), real Kiro usage, public GitHub repository with an OSI license and a root `/.kiro` (not gitignored), a working URL judges can access during judging (with test login steps if needed), a public YouTube video under 3 minutes, an explanation of Kiro usage, a category selection (not yet decided), and English submission content. Record only Kiro features that were actually used.

Hosting caveats (ADR-001): Vercel Hobby is for personal, non-commercial use; re-check that the demo fits before publishing. Supabase Free may pause inactive projects; plan availability for the judging period. Function timeouts must never cause a post to be published by mistake.

## First-task instruction (START HERE v2.0)

Read START HERE and the design SSOT, prepare Steering/Specs that follow the existing design, and report concretely which files were received and which are missing. Never report an unverified item as verified. Do not start billing, publishing or submission without permission.
