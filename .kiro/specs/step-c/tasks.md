# Step C: public random feed, posting, 6 backgrounds, owner history, deletion

Source: `docs/Elseglow_設計正本.md`, "工程5 Implementation Plan v1.0" §2 C ("ログイン不要のランダム公開フィード、投稿ポイント検証・6背景＋自動選択、本人履歴・削除・公開レスポンスの最小化。受入：30ポイントの仕様適用・背景ID保存・作者/日時/反応数非公開・未ログイン表示を実画面確認"), Part 1 "UI・背景と権限境界", "Architecture v0.2" (post states), "Technical Design v0.1" §1–3, "Technical Design v0.5" §1–2, "Technical Design v0.6" C, "UI Design Pack：桜テーマ・Web優先・投稿背景6種", PRD AC01, AC02, AC03, AC04, AC08, AC09.

Follow-ups carried in: `actionActor` end-to-end test (step B) applies only if this step adds a Server Action. This step uses Route Handlers, so the follow-up moves on.

## Tasks

- [x] T1 Migration `0003_posts.sql` (TD v0.1 §1–2, Architecture v0.2, TD v0.6 C). `posts` with `owner_id`, `body` (NULL only when deleted), `language` (ja/en), `background_id` (the 6 ids), `status` (6 states), `request_key` with `UNIQUE(owner_id, request_key)`, `random_key` for bounded random selection, timestamps. A trigger allows only the transitions in architecture.md and forbids body changes except erasure on deletion and revision of a rejected draft. Column-limited grants; `app_runtime` may read `app_settings`. Test: `db-permissions.test.ts`, `posts-db.test.ts`.
- [x] T2 Shared rules `src/shared/posts/` (AC04, AC08, AC12): point counting, background ids read from `kiroween_kiro_handoff_v1/asset-manifest.json` (SSOT), the post input schema. Test: unit tests incl. manifest ids equal the DB CHECK list.
- [x] T3 Post service (TD v0.1 §2–3, TD v0.5 §2): create (session required, NFC + trim, point limit from `app_settings`, background chosen or picked uniformly by the server, `request_key` idempotency: same key same body returns the existing post, same key other body is `conflict`, a new key with the same body is a new post), owner history (own non-deleted posts with body, time, status; keyset pagination, bounded), owner delete (erases the body; allowed from every state but `deleted`; another user's post is `not_found`), public feed (published only; id, body, language, background id; bounded random). Test: `posts-service.test.ts`.
- [x] T4 Route Handlers `GET /api/feed`, `POST /api/posts`, `GET /api/posts/mine`, `DELETE /api/posts/[id]` behind `requestActor`. Test: `posts-api.test.ts` incl. the public response field allowlist.
- [x] T5 Screens (TD v0.5 §1–2, UI Design Pack): public feed with "next" (no bottom tab bar or floating post button when logged out; empty state), composer with remaining points and background choice (input kept on error; retry reuses the request key), owner history with delete. Minimal ja/en message catalog; backgrounds served from `public/backgrounds/` as unchanged copies. Test: unit test that the copies match `CHECKSUMS.sha256`; screen check with Playwright.
- [x] T6 Docs and evidence.

## Acceptance (Implementation Plan v1.0 §2 C)

- The 30-point limit is applied on the server from `app_settings`, and the composer shows the remaining amount (T2, T3, T5).
- The chosen background id is stored, or one of the 6 is picked when none is chosen (T3).
- Public responses and screens show no author, time or reaction count (T3, T4, T5).
- Logged-out screens have no bottom tab bar and no floating post button (T5).

## Decisions taken here (proposals the design leaves to this step)

- **Point conversion** (AC04 "多言語のポイント換算方法は設計時に確定"): a wide character (Han, Hiragana, Katakana, Hangul, full-width forms) costs 1 point; any other character costs 1/3 point. Characters are user-perceived characters (grapheme clusters). 30 points = 30 Japanese characters or 90 Latin characters, about 15 English words, close in content. The limit is stored as points in `app_settings`; the counter shows whole remaining points.
- **Deletion while under review**: allowed. TD v0.2 §3 and §5 require that a late AI result cannot touch a deleted post, which presumes deletion during review.
- **Feed**: a batch of up to 10 random published posts per request, selected by an indexed random key so no request scans the table.
- **UI locale for now**: Japanese or English from the `elseglow_lang` cookie, else from `Accept-Language`; the selector comes with step F.

## Out of scope

Format checks for emoji, kaomoji and links and AI review (step D); thank-yous and reports (step E); translation, the language selector, sign-in screens and final visuals (step F).

## Open questions (not decided here)

- Rate limiting of posts per account.

## Follow-ups

From the Kiro review of step C (MINOR, not fixed here):

- `.kiro/steering/architecture.md` lists owner deletion from published, rejected, held and unpublished; the code also allows it from `reviewing`, as TD v0.2 §3/§5 presume. The steering table is on the approval path: update it in a PR the user approves.
- Feed randomness: a random start over fixed random keys favours posts after larger key gaps, and a batch is 10 neighbours. Bounded by design; consider re-rolling `random_key` periodically if the bias shows.
- A post deleted or unpublished while it sits in a fetched client batch stays visible until the batch ends (at most 9 more posts). The server never serves it again.
- `posts.body` is capped at 1000 characters; when admins can change the point limit (step E), bound the setting so the CHECK cannot be hit.
- The post language is the UI locale at post time; the selector and the author's language come with step F.
- Logged-out screens have no sign-in entry yet (step F screens). The brand text is a paragraph; the page h1 is visually hidden.
- Evidence still missing: readability on each of the 6 backgrounds and a desktop-width check (step F).
- Harness (approval path, user-approved PR): `codex-watch.mjs` only reports a Codex result for the current head. When a push lands while Codex is still reviewing the previous head, the finished review (with findings) never wakes the responder and the watch idles until its timeout. Observed on PR #6 (Codex finished on aa57515 after e4f1fb9 was pushed). Report unresolved Codex threads regardless of the reviewed commit.
