# Step D: pre-publication review, hold, retry, revision, appeal, race protection

Source: `docs/Elseglow_設計正本.md`, "工程5 Implementation Plan v1.0" §2 D ("ルール版SSOT、形式検査、構造化判定、review_attempt lease、再試行、本人再提出・異議、失敗時の非公開保持。受入：多重送信1件・旧AI回答で削除や管理者判断を覆さない・不正AI応答は公開不可"), "Architecture v0.3", "Technical Design v0.2" §1–5, "Technical Design v0.4" §2–3, "Technical Design v0.5" §1–3, "第2工程PRD完了承認" (review criteria), PRD AC05, AC06, AC07, AC08, AC13.

Follow-ups carried in: none of the step C follow-ups belongs to D.

## Tasks

- [x] T1 Migration `0004_moderation.sql` (TD v0.2 §1, §3; TD v0.4 §3): `moderation_rules` (`version` unique, `status` draft/active/retired, at most one active, `policy` with rule ids and texts in ja/en, `examples`), seeded with v1 from the approved criteria; `posts` gains `review_revision`, `policy_version`, `review_attempt_id`, `review_lease_until`; append-only `post_reviews` (`post_id`, `revision`, `source` ai/appeal/admin (format violations are not stored), `decision`, `rule_ids`, `certainty` (AC07), `reason`, `user_message`, `policy_version`, `attempt_id`, `decided_by`). The posts guard also requires a new revision for a revision and keeps review columns consistent. Column-limited grants. Test: `moderation-db.test.ts`, `db-permissions.test.ts`.
- [x] T2 Deterministic format checks `src/shared/moderation/format.ts` (AC05, TD v0.2 §1): emoji, kaomoji, links (URLs, bare domains, e-mail addresses). Never alters the text; returns the rule ids found. Ordinary punctuation and language marks pass. Test: unit tests with positive and negative examples in ja and en.
- [x] T3 AI contract `src/server/moderation/` (TD v0.2 §2): provider interface, the prompt built from body + pinned policy + examples only, strict output validation (decision enum, rule ids of the pinned version, reject needs a rule-linked reason). No production provider is connected (Human Gate): `MODERATION_PROVIDER` unset means every review fails safe and the post stays `reviewing`; a deterministic `local-fake` provider exists for tests and local development and is refused when `NODE_ENV=production`. Test: unit tests of validation and the fake.
- [x] T4 Review service (TD v0.2 §3, Architecture v0.3): `createPost` rejects format violations before storing (text kept on the client, rule ids returned), pins the active policy, stores `reviewing`, then runs the review: lease by one conditional update, AI call outside any transaction with a timeout shorter than the lease, result applied only if post id, status, revision and attempt id still match, in one transaction with the `post_reviews` row; failures keep `reviewing` and release the lease. Owner `retry` (reviewing, no live lease), `revise` (rejected only: new body, revision + 1, format check, new review) and `appeal` (rejected → held, once, history kept). Test: `moderation-service.test.ts` incl. concurrent reviews, late result after delete / revision / admin decision, invalid outputs, provider error, duplicate appeals.
- [x] T5 Route Handlers `POST /api/posts` (now returns the review outcome), `POST /api/posts/[id]/retry`, `/revise`, `/appeal`; owner post view includes the latest review explanation for rejected posts. Test: `moderation-api.test.ts`.
- [x] T6 Screens (TD v0.5 §1 3, §2): composer shows the outcome (published, rejected with criteria and explanation, held, could-not-finish with retry); format violations explained without clearing the text; history offers retry, revise and appeal where allowed. ja/en catalog entries for the rules. Screen check with Playwright.
- [x] T7 Docs and evidence.

## Acceptance (Implementation Plan v1.0 §2 D)

- Repeated submission gives one post (step C, kept) and one review result.
- A late AI result never overrides deletion, a revision or an admin decision.
- Invalid AI output, unknown rule ids and provider errors never publish; the text is kept and the post stays `reviewing`.

## Decisions taken here (proposals the design leaves to this step)

- **Appeal and revision do not run concurrently** (TD v0.5 candidate A): an appeal moves the post to `held`, and only `rejected` posts can be revised, so the state machine makes them exclusive. One appeal per revision.
- **Timing**: AI timeout 8 s, lease 30 s (TD v0.2 §3 asks for lease > timeout; Vercel function limits).
- **Kaomoji detection**: a bracketed group of 2+ characters made only of symbols, punctuation, kana-like face parts and Cyrillic/Greek face letters, plus a few frequent forms (`^^`, `^_^`, `orz`, `m(_ _)m`). Brackets around words are not kaomoji.
- **Format violations are not stored**: the post is not created, so nothing is kept on the server; the client keeps the text (AC05).

## Out of scope

Admin decisions on held posts, appeals and reports, admin retry, rule activation by admins (step E); translation (step F); a production AI provider (Human Gate).

## Open questions (not decided here)

- AI provider, model and cost limit (project.md "Open items"): needs the user before any production connection.

## Follow-ups

From the Kiro review of step D (MINOR, not fixed here):

- Admin rejections (step E) have no certainty; the owner outcome currently shows the "certain" wording when certainty is not "presumed". Step E decides the wording for admin decisions.
- `/retry` and `/revise` each make one AI call with no per-owner limit (no automatic retries). Include this in the cost limit when a provider is chosen.
- The synchronous review (8 s timeout, 30 s lease) runs inside a Route Handler: check the Vercel function duration limit before publishing.
- Owner deletion from `reviewing` is allowed (TD v0.2 §3/§5 presume it); `architecture.md` still lists four source states (see step C follow-ups).
- For the user: appeal and revision are exclusive (TD v0.5 candidate A) and the kaomoji heuristic is a proposal; both are listed under "Decisions taken here".
