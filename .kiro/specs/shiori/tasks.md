# 言の葉のしおり (`/shiori`): page, data contract, selection

Design sources:
- `docs/adr/ADR-003-kotonoha-shiori.md` (adopted 2026-11-14), sections 4–7. Acceptance criteria SH-01 to SH-13.
- `docs/Elseglow_設計正本.md`, "ADR-003 採用：独立ページ「言の葉のしおり」（2026-11-14）".
- UI rules kept: "UI Design Pack：桜テーマ・Web優先・投稿背景6種" (no bottom tab or floating button when logged out), START HERE v2.0 ja/en.

Kept unchanged: posts, moderation, admin, DB, translation path, `scripts/workflow/policy.mjs`, AC01–AC13.

This PR ships an empty entry list, so `/shiori` returns 404 and no link is shown (SH-13). The quotes arrive in a separate data PR that the user approves and merges (ADR-003 5.5).

## Tasks

- [x] T1 Data contract `src/shared/shiori/entries.ts`: a zod schema for one entry, the list (empty here) and the 10-entry threshold. An entry has:
  - id;
  - the original: text and language (ja or en);
  - the translation into the other language;
  - author, work and era in ja and en;
  - the check record: locator, edition, date checked, rights basis, translator.
- [x] T2 Pure selection and display model `src/shared/shiori/pick.ts`:
  - `pickEntry` takes an injected random source. It excludes the entry named by `after` when another one exists, and ignores unknown values.
  - `shioriView` returns the text shown for a UI language, whether it is a translation, and the original.
- [x] T3 Page `src/app/shiori/page.tsx`:
  - Returns 404 below the threshold, decided before any request data is read.
  - Inside `<Suspense>` (fallback `BrandHeader`), it calls `viewer()` and then reads `searchParams`. `viewer()` calls `connection()`, so the random pick runs at request time and is never prerendered or shared.
  - Shows one quote, author and work, era, a translated-from label with a `<details>` original, and the "another" link `/shiori?after=<id>`.
  - Uses the cream background only. No new image.
- [x] T4 Navigation: `Shell` gets a `shiori` screen and a small top-bar link, shown only above the threshold, for logged-out and signed-in viewers alike. The bottom tabs are unchanged.
- [x] T5 ja/en catalog entries.
- [x] T6 Tests (`src/shared/shiori/shiori.test.ts`):
  - SH-02: selection, including unknown and empty `after`, the one-entry and two-entry cases, and the empty list.
  - SH-03: the display model for each language.
  - SH-04: every entry passes the schema; ids are unique; no URL, emoji or kaomoji (`checkFormat`).
  - SH-05: no direct import of the translation, moderation, AI, repositories or posts service modules from `src/app/shiori` or `src/shared/shiori`.
  - SH-13: the threshold function.
  - Fixtures live in the test only.
- [ ] T7 (deferred to the data PR, where the page is visible) Check the rendered page in a browser on the data branch, where the page is visible:
  - logged out at 375 px and 1280 px, in ja and en;
  - the "another" link, and that the top bar does not wrap;
  - no post data, no bottom tabs.
  - Record the result in the PR.
