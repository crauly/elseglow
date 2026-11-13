# Step E: thank-yous, reports, moderator decisions, settings

Source: `docs/Elseglow_設計正本.md`, "工程5 Implementation Plan v1.0" §2 E ("定型送信制限と本人受信、通報、admin明示判断、設定変更。受入：無権限で状態変更不可・通報のみで非公開化しない・管理者の正式経路を検証"), "PRD 合意追加：静かな感謝・共感の伝達", "PRD確定：感謝・共感アクションの送信回数上限", "PRD訂正確定：通報にもログイン必須", "Technical Design v0.1" §1, "Technical Design v0.2" §1, §4, "Technical Design v0.4" §2, "Technical Design v0.5" §1 5, 7 and §2, PRD AC03, AC06, AC07, AC10, AC11, AC13.

Follow-ups carried in: step C (bound the point-limit setting so `posts.body` CHECK cannot be hit), step D (wording for admin rejections, which have no certainty).

## Tasks

- [x] T1 Migration `0005_interactions.sql`: `appreciations` (`post_id`, `sender_id`, `reaction_code`, `created_at`), `reports` (`post_id`, `reporter_id`, `reason_code`, `status` pending/resolved, `resolution`, `resolved_by`, `resolved_at`), grants for admin decisions (`post_reviews.decided_by`), settings updates and rule versions. Test: `interactions-db.test.ts`, `db-permissions.test.ts`.
- [x] T2 Thank-you service (AC10): logged-in, published posts only, fixed reaction codes, cumulative limit per sender and post from `app_settings` checked under a row lock, a gentle "already sent" answer at the limit; owner inbox grouped by post without senders. Test: `interactions-service.test.ts` incl. concurrent sends.
- [x] T3 Report service (AC11): logged-in, published posts only, fixed reasons, one open report per reporter and post, the post status never changes. Test: same file.
- [x] T4 Admin service (TD v0.4 §2, TD v0.5 §1 7, §2): DB role checked per request; lists of held posts (AI holds and appeals) and open reports with the text and review history; decisions held → published / rejected (rejection needs rules from the pinned version), published → unpublished, report resolution (keep / unpublish) — each a conditional update on the expected state plus the history row in one transaction; a stale decision is a conflict and changes nothing. Settings: point limit (1–333, the 1000-code-point body bound), thank-you limit (1–10); rule versions: add a new version and activate it, retiring the old one. Test: `admin-service.test.ts` incl. non-admin denial and stale decisions.
- [x] T5 Route Handlers: `POST /api/posts/[id]/thanks`, `POST /api/posts/[id]/report`, `GET /api/posts/thanks` (owner inbox), `/api/admin/queue`, `/api/admin/posts/[id]/decision`, `/api/admin/reports/[id]/resolution`, `/api/admin/settings`, `/api/admin/rules`. Test: `interactions-api.test.ts` (no admin endpoint usable by a regular account).
- [x] T6 Screens: thank-you and report on the feed for signed-in readers, inbox in "わたしの投稿", admin screen (queue, decisions, settings, rules) reachable only by admins. ja/en catalog. Playwright check.
- [x] T7 Docs and evidence.

## Acceptance (Implementation Plan v1.0 §2 E)

- No account without the admin role can change any state through the admin paths (T4, T5).
- A report alone never unpublishes (T3).
- Moderator decisions go only through the admin service with the DB role and are recorded with the decider (T4).

## Decisions taken here (proposals the design leaves to this step)

- **Reaction codes**: `thanks` (ありがとう), `memorable` (心に残りました), `warm` (温かい気持ちになりました), `reached` (届いたよ, wordless). The design gives these as examples.
- **Inbox shows no counts**: the owner sees which phrases reached each post, without numbers (the design leaves count display open and avoids metrics).
- **Report reasons**: `inappropriate`, `personal_info`, `advertising`, `off_purpose`, `other`; one open report per reporter and post.
- **Rule versions**: an admin adds a version by submitting its JSON; it becomes active at once and the previous one is retired.
- **Admin rejection wording**: "運営の確認の結果" with the rules, without a certainty sentence.
- **No appeal of a moderator's rejection**: the appeal goes to a moderator, so a moderator's rejection offers rewriting only (a revision starts a new review). Enforced in `appealRejected`, not only in the screen.

## Out of scope

Admin retry of unfinished reviews and notifications (not required by the step); translation and the language selector (step F).

## Open questions (not decided here)

- Abuse limits for reports and thank-yous beyond one per reporter/sender and post.

## Follow-ups

- A pending report on a post that is no longer published (held again) can only be closed with "keep"; unpublishing it is stale (Kiro delta review on e74a65b, pre-existing).

- For the user: confirm the moderator wording without a certainty sentence (AC07), no appeal of a moderator's rejection, immediate activation of rule versions, and abuse limits.
- Defense in depth considered and not added (the design puts admin authority in the service): a DB check that `post_reviews.source='admin'` rows name an admin, and a stricter `moderation_rules` status guard.
