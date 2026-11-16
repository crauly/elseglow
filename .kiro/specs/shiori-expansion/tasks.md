# 言の葉のしおり: growing to about 1,000 entries

> **Stopped by the user's decision of 2026-11-16** (ADR-003 "追記：運用").
> - The content stays in the current JSON files. No further development and no new collection of words.
> - Task E4: of the 21 candidates from PR #36, the user approved 14 on 2026-11-16 (moved unchanged to `approved.json` by `content:promote`). The other 7 (montgomery-new-day, li-jingyesi, baudelaire-invitation, verlaine-pluie, goethe-gipfeln, leopardi-infinito, castro-campanas) stay in `candidates.json`, are not published, and get no further research, changes or approval requests until the user says otherwise.
> - A PR that would publish unapproved words is not merged. The rest of this file is the record of what was planned and done.

Design sources:
- User request, 2026-11-16: grow the words to about 1,000, in stages. Unapproved words are never published.
- `docs/adr/ADR-003-kotonoha-shiori.md`: 4.4 (originals in ja or en only), 5.1 selection, 5.2 sources, 5.3 translation, 5.4 rights, 5.5 approval, 8.3 (the user checks translations and rights), and the addenda on ruby and content management.
- `content/shiori/README.md` (format, candidate → approved).

Nothing here changes those rules. Code changes beyond content tooling are out of scope.

## How one batch runs
The first batch is about 30 entries; later sizes are set by the user from the results (ADR-003 5.5, "追記：原文の言語"). Each batch goes through two PRs, so nothing reaches the page before the user approves it.

1. **Candidates PR** (`chore/shiori-candidates-<n>`): adds the entries to `content/shiori/candidates.json`. The app never reads that file, so this PR publishes nothing.
   - Per entry, before it is added:
     - **Selection (5.1):** a real author; no steering of the reader's feelings; no religious, national or political pull; no commands or lessons; no religious scripture, founders, or political or military leaders; reads correctly on its own, without the surrounding context.
     - **Source (5.2):** traced to a primary text, never a quotation collection, social media or a "said to be" attribution. `record.locator` and `record.edition` name the place and the edition. The original is compared character by character with that edition. For classics with variant texts, one edition is named and followed.
     - **Rights (5.4):** public domain in both Japan and the US. In Japan the author died in 1967 or earlier, with the wartime extension for Allied nationals checked. In the US the work was published in 1930 or earlier (as of 2026). If unclear, the entry is not used. The provider's terms are checked, and an edition whose editing could carry its own rights is not used. `record.rights` states the basis.
     - **Translation (5.3):** Elseglow's own. A generative-AI draft during development is allowed. The translation adds no feeling, fact or reading that is not in the original. A free rendering states its reason in the record.
     - **Readings:** every kanji in Japanese text has a reading, classical texts use modern kana, and compounds are natural units. The readings are cross-checked with kuromoji, but its result is never taken as correct by itself; every reading is confirmed in context.
     - **Originals in other languages** ("追記：原文の言語"): both the ja and en texts are translated directly from the original, never one from the other. The check method and any reference editions are recorded. The original must display correctly at 375 px and 1280 px. If standard fonts lack its characters, a fallback font with a licence that allows web delivery (for example the SIL Open Font License) is considered; only if it still cannot display correctly is the entry left out.
   - Kiro review (`elseglow-reviewer`) of every entry, then Codex and CI. The PR is a regular PR, because it publishes nothing.
   - Candidates are visible in the repository before the user approves them. Only entries whose source and rights basis are already confirmed are added. A doubtful entry is left out, not parked as a candidate.
2. **Approval PR** (`chore/shiori-approve-<n>`): `npm run content:promote -- <ids>` moves the entries the user approves, unchanged, from candidates to approved.
   - The PR description carries the table of the moved entries: original, translation, readings, source and rights basis.
   - The user's explicit approval, with its date and the PR's current head, is recorded on the PR. Only then does the PR merge through the gate. A new push needs a new approval (ADR-003 5.5; user decision 2026-11-16).
   - The gate does not check this approval, because `approved.json` is not on the approval path (the user decided not to change that for now). The record is therefore mandatory for every PR that touches `approved.json`, and no such PR merges without it.
   - Entries the user does not approve stay in candidates or are removed. They are never shown.

Balance (5.1): each candidates PR lists the batch's spread by region, era and author gender, and the running total. The criteria are never relaxed to even out numbers.

## Tasks
- [x] E1 `npm run content:promote -- <ids>` (`scripts/shiori-promote.mjs`, `src/shared/shiori/promote.ts`). It moves named candidates to the end of `approved.json`, unchanged. It validates both lists before and after, and refuses ids that are not candidates or are already approved. Tests: `promote.test.ts`.
- [x] E2 This plan.
- [x] E3 Data format and display for originals in other languages, and kuromoji as a development dependency for the readings check (PR #35, merged after PR #34).
- [x] E4 Candidates PR for batch 1: 21 entries in `candidates.json` (PR #36, merged). On 2026-11-16 the user approved 14 of them, moved unchanged to `approved.json` (branch chore/shiori-approve-1); the other 7 are on hold: not to be promoted, changed or put up for approval until the user says so.
  - Spread of the batch:
    - **Original language:** Japanese 6, English 5; other languages 10 (classical Chinese 3, French 2, German 2, Italian, Latin, Spanish).
    - **Region:** Japan 6, China 3, UK 2, US 2, Canada 1, France 2, Germany 2, Italy 1, ancient Rome 1, Spain 1. That is Europe and North America 12, East Asia 9; none from South or Southeast Asia, the Middle East, Africa, Latin America or Oceania.
    - **Era:** ancient 1, 8th century 3, 11th 1, 14th 1, 18th 1, 19th 9, early 20th 5.
    - **Gender:** women 5, men 16.
    - **Themes:** spring or the turning of the seasons in 6 entries; later batches should vary this.
  - Fewer than the 30 aimed at. Partly because the criteria were not relaxed, and partly by search scope: no haiku (Bashō, Issa, Shiki) and no further 方丈記 passages were sought in this batch, so 21 is not the limit of eligible material. Left out:
    - **Rights:** Robert Frost (Japan); 金子みすゞ (US publication 1984); 智恵子抄 (US publication 1941); Pushkin "Winter Morning" (the text at hand is a 1948 Soviet edition whose editing could not be cleared; unclear means out).
    - **Source or selection:**
      - 古今和歌集仮名序 (the transcription names no base edition);
      - 寺田寅彦「天災は忘れた頃に来る」 (not in his writings);
      - Rilke "Herbsttag" (an address to God);
      - Teasdale "There Will Come Soft Rains" (a war poem);
      - Keats "To Autumn" and Virgil (an excerpt would cut a sentence);
      - Blake (the edition at hand lacks the poem);
      - Bécquer (the transcription has a likely error that could not be checked against the scan).
  - Each original was compared with the transcription of its named edition (Aozora Bunko, Project Gutenberg, Wikisource), whitespace aside, not with scans. Every kuromoji difference was decided in context.
  - Display: each other-language original and 枕草子 were checked opened at 375 px and 1280 px on a local build with the candidates swapped in temporarily: every glyph shows, nothing overflows. The くの字点 in やう〳〵 shows as a slanted mark in horizontal text, as in the edition.
  - Next steps were stopped by the user's decision of 2026-11-16 (see the note at the top).
## Decisions (user, 2026-11-16)
1. Originals in languages other than Japanese and English are allowed; the UI stays ja/en. ADR-003 "追記：原文の言語".
2. The first batch is about 30 candidates; later sizes follow the results.
3. kuromoji is a development tool for checking readings; its result is never taken as correct by itself.
