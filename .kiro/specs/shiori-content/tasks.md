# 言の葉のしおり: content separated from code
Design sources:
- User decision, 2026-11-16 (recorded in `docs/adr/ADR-003-kotonoha-shiori.md`, "追記：コンテンツ管理").
- ADR-003 5.1–5.5 (selection, source check, translation quality, approval) and "追記：ルビ", unchanged.

Kept unchanged: random pick, ja/en switch, ruby, backgrounds, fades, the admin CMS for backgrounds, AC01–AC13. No DB, CMS or runtime AI for the words.

## Tasks
- [x] C1 `content/shiori/approved.json`: the 15 approved entries, exported from the code on `main` 021eb96. The parsed file is deep-equal to the former `SHIORI_ENTRIES`, so nothing in the content changed.
- [x] C2 `content/shiori/candidates.json`: empty, same format. The app never reads it.
- [x] C3 `src/shared/shiori/entries.ts`: schema and loader only. `parseShioriEntries` validates the approved file on load (schema and unique ids). `pick.ts` (selection and display) is unchanged.
- [x] C4 One written form (`content-format.ts`): one key per line and one ruby segment per line. `npm run content:format` rewrites both files without changing the data.
- [x] C5 Tests (`content.test.ts`):
  - both files are valid and in their written form;
  - the page shows exactly `approved.json`;
  - no id is both a candidate and approved;
  - no source file under `src/` or `scripts/` loads `candidates.json` (a mutation check with an added import fails it);
  - duplicates and invalid entries are refused.
- [x] C6 `content/shiori/README.md`: the format and the path from candidate to approved (ADR-003 5.5).
- [x] C7 Review fixes:
  - The guard now states the rule directly. Only `entries.ts` names the content directory, and it imports `approved.json` only, with no file-system reads. The scan covers `src/`, `scripts/`, `db/` and `next.config.*`.
  - Mutation checks fail it: a quoted import, a joined path to the candidates file, and a joined path to the directory.
  - `npm run content:format` validates first, so a file that breaks the schema or repeats an id is reported, not rewritten (checked with a duplicate id).
  - The README records that a malformed `approved.json` stops every page, and that tests and the build catch this before a merge.
- [x] C8 Scale check with 1,000 synthetic entries (the original file restored afterwards):
  - file size 1.7 MB in the written form;
  - load and validation 246 ms, against 159 ms with 15 entries (mostly process start);
  - `tsc --noEmit` 4.4 s, against 3.2 s with 15 entries.

Open, for the user: data PRs that change `approved.json` are regular PRs for the gate, so the user's content approval (ADR-003 5.5) depends on the PR procedure. Putting the file on the approval path would change `scripts/workflow/policy.mjs`, which is an approval-path and workflow change, so it is not done here.
