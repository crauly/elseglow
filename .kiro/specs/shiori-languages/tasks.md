# 言の葉のしおり: originals in other languages, and the readings checker
Design sources:
- `docs/adr/ADR-003-kotonoha-shiori.md` "追記：原文の言語（2026-11-16）", approved by the user for PR #34 head 2df3e8e, including the fallback-font licence condition.
- ADR-003 4.4, 5.1–5.5, "追記：ルビ", "追記：コンテンツ管理". `.kiro/specs/shiori-expansion/tasks.md` task E3.

Kept unchanged: the UI languages (ja/en), the 15 approved entries, the Japanese and English entry shapes, the random pick, ruby, backgrounds, fades, the admin CMS, and the candidate → approval → promote procedure.

## Tasks
- [x] L1 Schema (`entries.ts`): a third entry shape for an original in any other language.
  - `original: { language, text, dir? }`. `language` is a canonical BCP 47 tag other than ja and en, checked with `Intl.getCanonicalLocales`. `dir: "rtl"` is set for right-to-left scripts.
  - `translation: { ja: segments, en: text }`, both made directly from the original.
  - `record.translationCheck` (how the translations were checked, and any reference edition) is required for this shape. It is optional for Japanese and English originals, so the 15 approved entries stay unchanged.
  - The original has no readings; the Japanese translation does.
- [x] L2 View (`pick.ts`): both UI languages show a translation. The original carries its tag and `dir`. `languageName` names Japanese and English from the catalog and every other tag with `Intl.DisplayNames`, so adding a language needs no catalog change.
- [x] L3 Page: the original under 原文を表示 gets `lang` and `dir`, and its language name in the reader's language.
- [x] L4 kuromoji 0.1.2 (Apache-2.0) as an exact development dependency. `npm run content:readings [-- candidates|approved]` reports every reading that differs from kuromoji, and never decides by itself. On the approved file: 185 readings, 19 differences, all known.
  - `npm audit` shows the same 8 moderate findings as on `main` (the ESLint chain); kuromoji adds none.
- [x] L5 Tests: `languages.test.ts` covers the tags, both translations, the check record, `dir`, the unchanged shapes, the view and the language names. `ruby.test.ts` keeps the pinned text of the 15 earlier entries and lets later entries carry readings from the start.
- [x] L6 Browser check on a production build with a temporary Latin and an Arabic test entry (the content file restored afterwards).
- Not needed yet: a fallback font. When a candidate's script needs one, the font, its licence and the reason go into that PR.
