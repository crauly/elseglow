# 言の葉のしおり: readings (ruby)
Design sources:
- User decision, 2026-11-16 (recorded in `docs/adr/ADR-003-kotonoha-shiori.md`, "追記：ルビ").
- ADR-003 4.3/4.4 and 5.5 (data changes go through a data PR that the user approves). ADR-004 4.3 (readability) unchanged.

Rules, as decided:
- Japanese text is stored as `segments: [{ text, reading? }]` only; joined, the segments are the text. No second copy of the text.
- Every run of kanji has a `reading` in hiragana; compounds are one unit at their natural reading. Kana, punctuation and line breaks have none.
- In scope: every kanji in Japanese content: the body (a Japanese original or the Japanese translation of an English original), the original shown under "原文を表示", and the author, work and era names (user, 2026-11-16).
- Classical texts use modern kana in the readings (聲 こえ, 閑 しずか).
- Shown with HTML `<ruby>` and `<rt>`.

## Tasks
- [x] R1 `src/shared/shiori/ruby.ts`: `RubySegment`, `rubyTextSchema` with the rules (no kanji without a reading, a reading only on kanji, hiragana only, no two plain segments in a row), `plainText`, `withoutRuby`.
- [x] R2 `entries.ts`: an entry is one of two shapes by original language. A Japanese original stores `original.segments` and an English `translation`; an English original stores `original.text` and the Japanese `translation` as segments. `author.ja` and `work.ja` are segments. The 15 approved entries were converted by script: each kanji run got its reading in order, and the conversion stopped on any mismatch.
- [x] R3 `pick.ts`: the view carries segments for the text, the original, the author and the work; English is one segment without a reading.
- [x] R4 `RubyText` (`src/app/_components/ruby-text.tsx`) renders `<ruby>text<rt>reading</rt></ruby>`; used on `/shiori` and in the admin preview.
- [x] R5 Tests `ruby.test.ts`: the rules; every Japanese field of every entry; the joined text equals the approved text (SHA-256 of each field on `main` a4921e7, pinned in the test); English without readings; the rendered HTML.
- [x] R6 Reading check: an independent cross-check with the kuromoji analyser (IPADIC, not a project dependency). 162 readings, 20 different; 18 are the analyser's modern or out-of-context readings, and 2 are choices for the user (本性 ほんせい, 紫水晶 むらさきずいしょう). Classical texts use modern kana (聲 こえ, 閑 しずか).
- [x] R7 Browser check on a production build (375 px): ruby in the body, in the names and in the original under "原文を表示" (en UI); no horizontal overflow. The original now uses `leading-loose` like the body; across all 15 entries in ja and en, no reading touches the line above (smallest gap 4 px).
- [x] R9 Review fix: 入 in しみ入蝉 reads いる (the omitted る belongs to the reading).
- [x] R10 User decisions on the readings (2026-11-16): 本性 ほんしょう; 紫水晶 むらさきずいしょう kept; modern kana for classical texts; readings on the era names (`era.ja` is now segments: 鎌倉 かまくら, 江戸 えど, 明治 めいじ, 時代 じだい, 世紀 せいき; the digits in 19世紀 are not kanji). The era is pinned with the other fields.
- [x] R8 The user approved the readings on the final head f22793c (ADR-003 5.5), recorded on PR #30; the PR merged through the gate as 021eb96.
