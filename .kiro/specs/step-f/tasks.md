# Step F: ja/en UI, translated and original text, sign-in screens, finish

Design sources in `docs/Elseglow_設計正本.md`:
- Part 1 "Kiro実装の実行順序" F: 「日英UI／訳文表示・原文表示、画面の完成度、必要最小限の検証・提出説明」.
- Part 1 START HERE v2.0, the ja/en paragraph: translations reused per original version and target language; on failure, the original with its language; the original is the only authority.
- "ブランド・提出版言語範囲の変更" acceptance criteria: switching ja/en changes the UI and the published body's display language; both directions; original viewable; no leak of non-public posts or identifying data; fallback to the original on failure; no other languages in the menu.
- "多言語初期対象の確定・翻訳品質方針": translate on request, key by original version, target language and engine version, invalidate on resubmission, label translated vs original.
- "工程5 Implementation Plan v1.0" §2 F: mobile display, failure and empty states, access checks, E2E within reason, English submission material.
- TD v0.3: sign-in and restore. TD v0.6 C: deletion erases copies, translations included.
- Brand hierarchy: "ブランド表示階層の確定". Icon: `kiroween_kiro_handoff_v1/assets/app-icon/README-ICON.md`.

Human Gates kept:
- No translation engine or billing is connected. `TRANSLATION_PROVIDER` unset means every translation falls back to the original. `local-fake` is for tests and development only.
- Deployment, publishing and submission stay with the user.

## Tasks

- [x] T1 Translation storage and service. (Grant checks in `db-permissions.test.ts`, concurrent deletion in `translation.test.ts`.)
  - Migration `0006_translations.sql`: `post_translations` (`post_id`, `revision`, `target_language`, `engine`, `body`, `created_at`), primary key on (post, revision, target, engine). `app_runtime` gets select, insert and delete only.
  - Provider contract: body and source/target language only, timeout, strict output check.
  - Service: published posts only; same language returns the original; cache, else provider outside any transaction; a failure returns the original with its language. Deleting a post erases its translations in the deletion transaction.
  - Tests: `translation-service.test.ts`, `db-permissions`.
- [x] T2 `GET /api/posts/[id]/translation?to=ja|en`, public, returning only body and language.
  - The feed fetches a translation when the reader's language differs from the post's.
  - The label states "translated from …" or "original (…)", with a toggle for the original.
  - The fallback text says the post could not be translated and names the original's language.
  - Test: `translation-api.test.ts`.
- [x] T3 Language selector (ja/en only) on every screen: cookie `elseglow_lang`, then a page refresh. The document `lang` follows the UI language.
- [x] T4 Account screens (`/account`) using the step B client flow:
  - create a key: passphrase, encrypted local copy, backup file download, register;
  - sign in with the local key;
  - restore from a backup file, which never creates an account;
  - sign out.
  - Logged-out screens get a sign-in link at the top and where sign-in is needed (post, my posts, moderation).
- [x] T5 Finish:
  - app icon from the provided PNGs (copied, not modified) as favicon and apple-touch icon;
  - readability on all 6 backgrounds;
  - desktop width;
  - keyboard and screen-reader labels;
  - empty and failure states;
  - Playwright pass.
- [x] T6 English `README.md`: what it is, run and test commands, Kiro usage pointing to `docs/kiro-harness-evidence.md`, test login steps, Human Gates still open. Evidence.

## Acceptance

- Switching ja/en changes the UI and shows published bodies in the reader's language (translated) with the original one tap away. No other language is offered.
- A translation never exists for a non-published or deleted post through the API, and deleting a post erases its translations.
- Translation failure shows the original with its language, never an error instead of the post.
- A restore that does not match an account never creates one.

## Decisions taken here (the design leaves them to implementation)

- **Cache location:** table `post_translations` in `app_private`. Key: post, revision (the original version), target language, engine id.
- **Generation:** on request, for the requested language only. Bodies of published posts never change, so a new revision (only possible before publication) needs no invalidation step. Deletion erases.
- **Output check:** the translation must be non-empty and at most 4000 characters. Point limits are not re-applied to translations (design).

## Open questions (not decided here)

- Translation engine, cost limit and per-client limits for the public translation endpoint: Human Gate before a provider is connected.

## Follow-ups

- The static document starts with `lang="en"` until the client sets the UI language (Cache Components keep the root layout static); every screen's content has its own `lang` from the server render.
- Precondition for connecting any translation engine (Human Gate): a per-client limit on the public translation endpoint, and a short negative cache so a failing or slow engine is not called again on every request (Kiro review, step F).
- The document `lang` before hydration needs an owner decision: keep the static root layout (Cache Components) or render the root per request.
- Display after a deletion during the provider call: the reader may see that one freshly generated text (at most the 5-second timeout window); nothing is stored.
- Deployment checks (Vercel, Supabase pooler) and the video are outside the repository and wait for the owner.
