// Cross-checks the readings of the shiori content with kuromoji (IPADIC), a development tool
// (ADR-003 "追記：原文の言語"). It only reports: kuromoji is often wrong on classical texts, names and
// compounds, so every difference, and every reading it agrees with, is still confirmed in context.
// Usage: npm run content:readings [-- candidates|approved]   (default: candidates)
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import path from "node:path";
import { parseShioriEntries } from "../src/shared/shiori/entries.ts";
import { shioriView } from "../src/shared/shiori/pick.ts";

const which = process.argv[2] ?? "candidates";
if (which !== "candidates" && which !== "approved") throw new Error("Say candidates or approved.");
const entries = parseShioriEntries(JSON.parse(readFileSync(`content/shiori/${which}.json`, "utf8")));
const require = createRequire(import.meta.url);
const kuromoji = require("kuromoji");
const dicPath = path.join(path.dirname(require.resolve("kuromoji/package.json")), "dict");
const toHiragana = (value) => value.replace(/[\u30a1-\u30f6]/g, (char) => String.fromCharCode(char.charCodeAt(0) - 0x60));

kuromoji.builder({ dicPath }).build((error, tokenizer) => {
  if (error) throw error;
  let total = 0;
  const differ = [];
  for (const entry of entries) {
    const view = shioriView(entry, "ja");
    for (const [field, segments] of Object.entries({ text: view.text, author: view.author, work: view.work, era: view.era })) {
      const text = segments.map((segment) => segment.text).join("");
      const tokens = tokenizer.tokenize(text);
      // One slot per UTF-16 code unit, the same unit as `.length` and `at` below, so characters
      // outside the Basic Multilingual Plane (for example 𠮷) keep the offsets aligned.
      const owner = tokens.flatMap((token, index) => Array.from({ length: token.surface_form.length }, () => index));
      let at = 0;
      for (const segment of segments) {
        if (segment.reading) {
          total++;
          const covering = [...new Set(Array.from({ length: segment.text.length }, (_, i) => owner[at + i]))].map((index) => tokens[index]);
          // Where the first token covering this segment starts in the text.
          const tokenStart = owner.indexOf(owner[at]);
          const surface = covering.map((token) => token.surface_form).join("");
          const theirs = toHiragana(covering.map((token) => (token.reading && token.reading !== "*" ? token.reading : token.surface_form)).join(""));
          // Our reading of the same span: the readings of kanji segments and the kana between them.
          let ours = "";
          let pos = 0;
          for (const other of segments) {
            const end = pos + other.text.length;
            if (end > tokenStart && pos < tokenStart + surface.length) {
              const from = Math.max(tokenStart, pos) - pos;
              const to = Math.min(tokenStart + surface.length, end) - pos;
              ours += other.reading ?? toHiragana(other.text.slice(from, to));
            }
            pos = end;
          }
          if (ours !== theirs) differ.push(`${entry.id} ${field}: ${segment.text}=${segment.reading} | kuromoji ${surface}=${theirs}, ours ${ours}`);
        }
        at += segment.text.length;
      }
    }
  }
  for (const line of differ) console.log(line);
  console.log(`\n${which}: ${entries.length} entries, ${total} readings, ${differ.length} differ from kuromoji. Decide every difference in context; agreement is not proof.`);
});
