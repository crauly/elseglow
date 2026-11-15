# 言の葉のしおり: backgrounds and UI refresh (ADR-004, part 1)
Design sources:
- `docs/adr/ADR-004-shiori-backgrounds-cms.md` (adopted 2026-11-15), sections 4–7. Acceptance criteria SB-01 to SB-15.
- `docs/adr/ADR-003-kotonoha-shiori.md` (SH-01 to SH-13 stay valid).
Kept unchanged: post backgrounds (6 kinds), posts, moderation, admin, DB, translation path, AC01–AC13.
Part 1 (PR #25, merged) ships the 5 built-in backgrounds and the redesigned page. Part 2 (separate PR) adds admin management of added backgrounds: migration 0008, admin and image routes, SB-02 and SB-06 to SB-13.
## Tasks, part 1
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
## Tasks, part 2 (ADR-004 5)
- [x] U1 Migration `db/migrations/0008_shiori_backgrounds.sql`: table `app_private.shiori_backgrounds` (5.3 columns, CHECKs on size, dimensions and hash, `sha256` unique, index on `created_by`); `app_runtime` gets select, insert, delete and `update (enabled)` only; sealed against PUBLIC and the API roles in the same file.
- [x] U2 `src/shared/shiori/upload.ts`: limits (3 MB, 1 MB, 25 MP, 1920 px, q85, 20 images), problem codes, the browser size check and the mapping of server answers, including a platform 413 (SB-13).
- [x] U3 `src/server/shiori/convert.ts`: format from the first bytes (PNG, JPEG, WebP only), APNG and multi-frame refused, pixel limit, then rotate → sRGB → at most 1920 px → WebP q85 without metadata; output over 1 MB refused.
- [x] U4 Repository `src/server/repositories/shiori-backgrounds.ts`: list without `image`, enabled ids, add under `pg_advisory_xact_lock` (duplicate hash → existing row, then the 20-image cap, then insert), enable/disable, physical delete, image head (enabled + hash) and image.
- [x] U5 Service `src/server/services/shiori-backgrounds.ts`: `requireAdmin` first in every admin function; the page pool falls back to the built-in 5 when the list cannot be read (SB-02); image answers re-check `enabled` on every request, so disabling or deleting works at once and a matching ETag never gives 304 for a missing image.
- [x] U6 Routes: `GET`/`POST /api/admin/shiori-backgrounds` (raw body, role checked before the body is read, capped reader), `PATCH`/`DELETE /api/admin/shiori-backgrounds/[id]`, `GET /api/admin/shiori-backgrounds/[id]/image`, public `GET /shiori/backgrounds/[id]` (`image/webp`, `nosniff`, `no-cache`, ETag). New error code `payload_too_large` → 413. No `runtime` export: Cache Components does not allow it and the default is Node.js.
- [x] U7 Page: the pool is the built-in 5 plus the enabled added images. SH-05 guard narrowed to allow exactly the backgrounds service and the DB client, and a new check limits the service's own server imports.
- [x] U8 Admin section in `/admin` (`shiori-backgrounds-panel.tsx`): add, list with thumbnail, state and time (UTC), preview behind the words, enable/disable, delete with confirmation; the built-in 5 listed, not changeable. ja/en messages.
- [x] U9 PR #25 review points: background ids recorded across requests; English translated entry with the original opened; Evidence Ledger entry; SB-03 test catches any text colour; the background reaches the bottom edge (signed in and out).
- [x] U10 Tests: `convert.test.ts` (SB-07, SB-08), `upload.test.ts` (SB-13), `services/shiori-backgrounds.test.ts` (SB-01, SB-02), `tests/integration/shiori-backgrounds.test.ts` (SB-06, SB-07 at the route, SB-09, SB-10, SB-11), `db-permissions.test.ts` (SB-12); `shared-database.test.ts` checks the sealing of every object, including the new table.
- [x] U11 Apply 0008 to the shared database: Human Gate (`docs/database.md`), after a capacity check and the user's approval (applied 2026-11-15; Evidence Ledger).
## Tasks, part 3: fade (user request, 2026-11-15)
- [x] F1 The words fade in on display (700 ms); the background fades in once its image has loaded (700 ms, at most 2.5 s wait). "ほかの言葉にふれる" fades both out (450 ms), then loads the next pick, which fades in. Client component `src/app/shiori/shiori-stage.tsx`, keyed by word and background; timings in `src/shared/shiori/fade.ts` and `globals.css`.
- [x] F2 Kept: the link works without JavaScript; modified and middle clicks keep the browser's behaviour; `prefers-reduced-motion: reduce` turns off the animation and the delay; the button ignores repeated clicks while leaving. Readability rules (ADR-004 4.3) unchanged; the SB-03 colour test reads the page and the stage.
- [x] F3 Tests: `fade.test.ts` (click rule, leave sequence with fake timers including cancel and recovery, CSS timings, reduced motion). Browser check on a production build (Playwright MCP): opacity per frame; another link or Back during the fade-out wins; a next page that never arrives recovers after 8 s.
- [x] F4 Review fixes: pending navigation cancelled on unmount, another link and Back; recovery after `SHIORI_NAVIGATION_TIMEOUT_MS`; background visible without JavaScript (noscript rule); image preloaded from the server render; `aria-busy` while leaving.
