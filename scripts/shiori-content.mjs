// Rewrites content/shiori/approved.json and candidates.json in their one written form
// (src/shared/shiori/content-format.ts). Changes layout only; the parsed data stays identical.
// Usage: npx tsx scripts/shiori-content.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { formatShioriContent } from "../src/shared/shiori/content-format.ts";
import { parseShioriEntries } from "../src/shared/shiori/entries.ts";

for (const file of ["content/shiori/approved.json", "content/shiori/candidates.json"]) {
  const data = JSON.parse(readFileSync(file, "utf8"));
  // A file that breaks the schema or repeats an id is reported, not rewritten.
  parseShioriEntries(data);
  const formatted = formatShioriContent(data);
  if (!isDeepStrictEqual(JSON.parse(formatted), data)) throw new Error(`${file}: formatting changed the data`);
  writeFileSync(file, formatted);
  console.log(`${file}: ${Array.isArray(data) ? data.length : "?"} entries`);
}
