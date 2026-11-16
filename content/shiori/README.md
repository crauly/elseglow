# 言の葉のしおり: content

The words shown on `/shiori` (ADR-003, `docs/adr/ADR-003-kotonoha-shiori.md`). Code and content are separate: the app reads only `approved.json`, validates it on load, and picks and shows entries from it.

| File | Contents | Read by the app |
|---|---|---|
| `approved.json` | Published entries. The user has approved each one. | Yes |
| `candidates.json` | Entries being prepared or waiting for the user's check. | Never (a test enforces this) |

Both files use the same entry format (`shioriEntrySchema` in `src/shared/shiori/entries.ts`):
- `id`: stable, URL-safe.
- `original`: the language (`ja` or `en`) and the words as written. Japanese is stored as ruby segments (`segments: [{ text, reading? }]`), English as `text`.
- `translation`: the words in the other language. Ruby segments if Japanese, text if English.
- `author`, `work`, `era`: `ja` as ruby segments, `en` as text.
- `record`: where in the work (`locator`), the edition checked (`edition`), the date checked (`checkedOn`), the rights basis (`rights`) and who translated (`translator`).

Rules for Japanese text, checked by tests: every kanji has a reading in hiragana, compounds are one unit at their natural reading, and kana, punctuation and line breaks have none. Classical texts use modern kana in the readings.

## From candidate to approved

The criteria and checks of ADR-003 5.1–5.5 apply unchanged:
1. Add the entry to `candidates.json`, with the original compared character by character with a primary edition and the rights basis recorded.
2. The user checks the source, the translation, the rights basis and the readings.
3. A data PR moves the entry from `candidates.json` to `approved.json` with `npm run content:promote -- <id> [<id> ...]`. The command moves entries unchanged and refuses an id that is not a candidate or is already approved. The user's explicit approval of that content, with its date and the PR's current head, is recorded on the PR. The PR then merges through the normal gate. A new push needs a new approval. The gate does not check this record, so it is mandatory for every PR that touches `approved.json`.

The batch plan for growing to about 1,000 entries is in `.kiro/specs/shiori-expansion/tasks.md`.

Only `src/shared/shiori/entries.ts` loads content, and only `approved.json`; a test enforces this. A malformed `approved.json` stops every page, not only `/shiori`, because the top bar asks whether the page is available. The tests and the build catch this before a merge, and nothing malformed is ever shown.

After editing either file, run `npm run content:format`. It refuses a file that breaks the schema. A test refuses files that are not in this layout, so each changed segment shows as one line in the PR.
