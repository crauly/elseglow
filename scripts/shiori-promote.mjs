// Moves approved candidates into content/shiori/approved.json, unchanged (ADR-003 5.5).
// Run only after the user has approved those entries for the data PR's current head.
// Usage: npm run content:promote -- <id> [<id> ...]
import { readFileSync, writeFileSync } from "node:fs";
import { formatShioriContent } from "../src/shared/shiori/content-format.ts";
import { promoteEntries } from "../src/shared/shiori/promote.ts";

const APPROVED = "content/shiori/approved.json";
const CANDIDATES = "content/shiori/candidates.json";
const ids = process.argv.slice(2);
const read = (file) => JSON.parse(readFileSync(file, "utf8"));
const { approved, candidates } = promoteEntries(read(APPROVED), read(CANDIDATES), ids);
// Both files are prepared before either is written. If a write still fails, the content test
// "no entry is both a candidate and approved" stops the PR; restore both files with git and re-run.
const files = [
  [APPROVED, formatShioriContent(approved)],
  [CANDIDATES, formatShioriContent(candidates)],
];
for (const [file, text] of files) writeFileSync(file, text);
console.log(`moved ${ids.length}: ${ids.join(", ")}; approved ${approved.length}, candidates ${candidates.length}`);
