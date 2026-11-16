# 言の葉のしおり: growing to about 1,000 entries
Design sources:
- User request, 2026-11-16: grow the words to about 1,000, in stages. Unapproved words are never published.
- `docs/adr/ADR-003-kotonoha-shiori.md`: 4.4 (originals in ja or en only), 5.1 selection, 5.2 sources, 5.3 translation, 5.4 rights, 5.5 approval, 8.3 (the user checks translations and rights), and the addenda on ruby and content management.
- `content/shiori/README.md` (format, candidate → approved).

Nothing here changes those rules. Code changes beyond content tooling are out of scope.

## How one batch runs
A batch is 20–30 entries (ADR-003 5.5). Each batch goes through two PRs, so nothing reaches the page before the user approves it.

1. **Candidates PR** (`chore/shiori-candidates-<n>`): adds the entries to `content/shiori/candidates.json`. The app never reads that file, so this PR publishes nothing.
   - Per entry, before it is added:
     - **Selection (5.1):** a real author; no steering of the reader's feelings; no religious, national or political pull; no commands or lessons; no religious scripture, founders, or political or military leaders; reads correctly on its own, without the surrounding context.
     - **Source (5.2):** traced to a primary text, never a quotation collection, social media or a "said to be" attribution. `record.locator` and `record.edition` name the place and the edition. The original is compared character by character with that edition. For classics with variant texts, one edition is named and followed.
     - **Rights (5.4):** public domain in both Japan and the US. In Japan the author died in 1967 or earlier, with the wartime extension for Allied nationals checked. In the US the work was published in 1930 or earlier (as of 2026). If unclear, the entry is not used. The provider's terms are checked, and an edition whose editing could carry its own rights is not used. `record.rights` states the basis.
     - **Translation (5.3):** Elseglow's own. A generative-AI draft during development is allowed. The translation adds no feeling, fact or reading that is not in the original. A free rendering states its reason in the record.
     - **Readings:** every kanji has a reading, classical texts use modern kana, and compounds are natural units. The readings are cross-checked against a morphological analyser, and every difference is decided by hand.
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
- [ ] E3 Candidates PR for batch 1 (20–30 entries), after the user's answers to the open questions below.

## Open questions for the user
1. **Languages of the originals.** ADR-003 4.4 allows only Japanese and English originals, and says a wider range needs an ADR revision. Under 4.4, "words from many countries" means authors who wrote in Japanese or English. Words originally written in other languages (classical Chinese poems, French, Latin, and so on) would need that revision first.
2. **Batch size and pace.** The user checks every translation and rights basis (8.3). About 1,000 entries at 20–30 per batch is 35–50 batches.
3. **A readings checker in the project.** The cross-check for PR #30 used kuromoji from outside the project. Adding it as a development dependency would let a script check every batch the same way. It would be a new library (coding standards: state why and record it in the PR).
