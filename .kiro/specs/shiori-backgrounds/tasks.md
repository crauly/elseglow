# 言の葉のしおり: backgrounds and UI refresh (ADR-004, part 1)
Design sources:
- `docs/adr/ADR-004-shiori-backgrounds-cms.md` (adopted 2026-11-15), sections 4–7. Acceptance criteria SB-01 to SB-15.
- `docs/adr/ADR-003-kotonoha-shiori.md` (SH-01 to SH-13 stay valid).
Kept unchanged: post backgrounds (6 kinds), posts, moderation, admin, DB, translation path, AC01–AC13.
This part ships the 5 built-in backgrounds and the redesigned page. The admin CMS for added backgrounds (migration 0008, admin routes, SB-02 and SB-06 to SB-13) is part 2, in a separate PR.
## Tasks
- [x] T1 `sharp` (exact version) as a direct dependency, used by the conversion script and the SB-05 test.
- [x] T2 `src/shared/shiori/backgrounds.json`: id and original file name of the 5 built-in backgrounds, the SSOT read by the page code and the script.
- [x] T3 `scripts/shiori-backgrounds.mjs`: converts each original in `design/assets/shiori-backgrounds/` into `public/shiori/<id>.webp` (same size, lossy WebP q85, the deviation approved in ADR-004 7.3). Originals are only read.
- [x] T4 `src/shared/shiori/backgrounds.ts`: `builtInBackgrounds()`, `pickBackground(candidates, random)` (independent of the word, repeats allowed), the backing class (`bg-white/85`) and the allowed text colours (stone-800/700/600).
- [x] T5 Page `src/app/shiori/page.tsx`: a decorative background (`aria-hidden`, no alt text) picked per request after `connection()`; the two-line title "Leaves of Words" above "言の葉のしおり" in ja and en; every text on the white backing; era line moved from stone-500 to stone-600.
- [x] T6 Catalog: `shioriTitle` replaced by `shioriTitleEn` and `shioriTitleJa`.
- [x] T7 Tests `src/shared/shiori/backgrounds.test.ts`:
  - SB-01: `pickBackground` with a fixed random source, every candidate reachable, empty list.
  - SB-03: backing opacity ≥ 85%, each allowed colour ≥ 4.5:1 over black behind the backing, no other `text-stone-*` on the page.
  - SB-04: catalog values and the heading order on the page.
  - SB-05: originals match `design/CHECKSUMS.sha256`; copies are WebP, same size, mean pixel difference ≤ 3.
- [x] T8 Browser check (Playwright MCP) against a local migrated database: 375 px and 1280 px, logged out; background ids vary per request.
