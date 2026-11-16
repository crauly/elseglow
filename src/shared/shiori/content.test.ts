import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { formatShioriContent } from "./content-format";
import { SHIORI_ENTRIES, parseShioriEntries } from "./entries";

const APPROVED = "content/shiori/approved.json";
const CANDIDATES = "content/shiori/candidates.json";
const read = (file: string) => readFileSync(file, "utf8");

/** Every source file of the app, for the import checks. */
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const file = path.join(dir, name);
    if (statSync(file).isDirectory()) return sources(file);
    return /\.(ts|tsx|mjs|js)$/.test(name) && !/\.test\.(ts|mjs)$/.test(name) ? [file] : [];
  });
}

describe("content files (ADR-003 addendum: content management)", () => {
  it.each([APPROVED, CANDIDATES])("%s is valid and in its one written form", (file) => {
    const data: unknown = JSON.parse(read(file));
    expect(() => parseShioriEntries(data)).not.toThrow();
    expect(read(file)).toBe(formatShioriContent(data));
  });

  it("the page shows exactly the approved entries", () => {
    expect(SHIORI_ENTRIES).toEqual(JSON.parse(read(APPROVED)));
  });

  it("no entry is both a candidate and approved", () => {
    const approved = new Set(parseShioriEntries(JSON.parse(read(APPROVED))).map((entry) => entry.id));
    const candidates = parseShioriEntries(JSON.parse(read(CANDIDATES))).map((entry) => entry.id);
    expect(candidates.filter((id) => approved.has(id))).toEqual([]);
  });

  it("only entries.ts loads content, and only the approved file", () => {
    const loader = path.resolve("src/shared/shiori/entries.ts");
    // The content tools for maintainers; the app never runs them.
    const tools = ["shiori-content.mjs", "shiori-promote.mjs", "shiori-readings.mjs"].map((name) => path.resolve("scripts", name));
    const files = [...sources(path.resolve("src")), ...sources(path.resolve("scripts")), ...sources(path.resolve("db")), ...readdirSync(".").filter((name) => /^next\.config\./.test(name)).map((name) => path.resolve(name))];
    expect(files.length).toBeGreaterThan(20);
    for (const file of files) {
      if (tools.includes(file)) continue;
      const source = read(file);
      // The content directory, built or quoted, appears nowhere but in the loader.
      const mentions = /content[\\/"'`,\s]+shiori|["'`]shiori["'`]\s*,\s*["'`](approved|candidates)/.test(source) || /candidates(\.json|["'`])/.test(source);
      if (file !== loader) expect(mentions, file).toBe(false);
    }
    const imports = [...read(loader).matchAll(/(?:from\s+|import\s*\(?\s*)["']([^"']+)["']/g)].map((match) => match[1]);
    expect(imports.filter((specifier) => specifier?.includes("content/"))).toEqual(["../../../content/shiori/approved.json"]);
    expect(read(loader)).not.toMatch(/node:fs|readFile|readdir/);
  });

  it("refuses a duplicate id and an entry that breaks the schema", () => {
    const [first] = JSON.parse(read(APPROVED)) as unknown[];
    expect(() => parseShioriEntries([first, first])).toThrow(/Duplicate shiori entry id/);
    expect(() => parseShioriEntries([{ ...(first as object), id: "Not An Id" }])).toThrow();
    expect(() => parseShioriEntries({})).toThrow();
  });
});

describe("written form", () => {
  it("puts one ruby segment on each line and keeps the data", () => {
    const data = [{ id: "a", original: { language: "ja", segments: [{ text: "月", reading: "つき" }, { text: "は" }] }, list: [] }];
    const written = formatShioriContent(data);
    expect(written).toContain('\n        {"text":"月","reading":"つき"},\n        {"text":"は"}\n');
    expect(JSON.parse(written)).toEqual(data);
    expect(written.endsWith("]\n")).toBe(true);
  });
});
