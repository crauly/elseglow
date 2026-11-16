import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { checkFormat } from "@/shared/moderation/format";
import { SHIORI_ENTRIES, SHIORI_MIN_ENTRIES, shioriAvailable, shioriEntrySchema, type ShioriEntry } from "./entries";
import { pickEntry, shioriView } from "./pick";
import { plainText } from "./ruby";

const common = {
  author: { ja: [{ text: "作者", reading: "さくしゃ" }], en: "Author" },
  work: { ja: [{ text: "作品", reading: "さくひん" }], en: "Work" },
  era: { ja: [{ text: "江戸", reading: "えど" }, { text: "時代", reading: "じだい" }], en: "Edo period, 17th century" },
  record: { locator: "1", edition: "edition", checkedOn: "2026-11-14", rights: "public domain", translator: "Elseglow" },
};
const entry = (id: string, language: "ja" | "en" = "ja"): ShioriEntry =>
  language === "ja"
    ? { id, ...common, original: { language, segments: [{ text: "原文", reading: "げんぶん" }, { text: id }] }, translation: `translation ${id}` }
    : { id, ...common, original: { language, text: `original ${id}` }, translation: [{ text: "訳", reading: "やく" }, { text: id }] };
const fixed = (value: number) => () => value;

describe("approved entries (SH-04)", () => {
  it("each entry passes the schema", () => {
    for (const item of SHIORI_ENTRIES) expect(shioriEntrySchema.safeParse(item).success, item.id).toBe(true);
  });

  it("ids are unique", () => {
    const ids = SHIORI_ENTRIES.map((item) => item.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("no shown text contains a link, an emoji or a kaomoji", () => {
    for (const item of SHIORI_ENTRIES) {
      const view = shioriView(item, "ja");
      const english = shioriView(item, "en");
      const texts = [view.text, view.original.text, view.author, view.work, view.era, english.text, english.original.text, english.author, english.work, english.era].map(plainText);
      for (const value of texts) expect(checkFormat(value), `${item.id}: ${value}`).toEqual([]);
    }
  });
});

describe("schema (SH-04)", () => {
  it("accepts a complete entry", () => {
    expect(shioriEntrySchema.safeParse(entry("a")).success).toBe(true);
  });

  it("rejects a language other than ja or en, a missing record field, an empty translation and extra keys", () => {
    expect(shioriEntrySchema.safeParse({ ...entry("a"), original: { language: "fr", text: "x" } }).success).toBe(false);
    // The Japanese side must be segments, the English side plain text, never the other way.
    expect(shioriEntrySchema.safeParse({ ...entry("a"), original: { language: "ja", text: "原文" } }).success).toBe(false);
    expect(shioriEntrySchema.safeParse({ ...entry("b", "en"), translation: "訳" }).success).toBe(false);
    const record: Partial<ShioriEntry["record"]> = { ...entry("a").record };
    delete record.rights;
    expect(shioriEntrySchema.safeParse({ ...entry("a"), record }).success).toBe(false);
    expect(shioriEntrySchema.safeParse({ ...entry("a"), translation: " " }).success).toBe(false);
    expect(shioriEntrySchema.safeParse({ ...entry("a"), popularity: 1 }).success).toBe(false);
    expect(shioriEntrySchema.safeParse({ ...entry("a"), id: "A b" }).success).toBe(false);
  });
});

describe("pickEntry (SH-02)", () => {
  const list = [entry("a"), entry("b"), entry("c")];

  it("maps the random value onto the list", () => {
    expect(pickEntry(list, undefined, fixed(0))?.id).toBe("a");
    expect(pickEntry(list, undefined, fixed(0.5))?.id).toBe("b");
    expect(pickEntry(list, undefined, fixed(0.999))?.id).toBe("c");
  });

  it("never repeats the entry shown just before when another exists", () => {
    for (const value of [0, 0.34, 0.67, 0.999]) expect(pickEntry(list, "b", fixed(value))?.id).not.toBe("b");
  });

  it("alternates with two entries", () => {
    const two = [entry("a"), entry("b")];
    expect(pickEntry(two, "a", fixed(0.9))?.id).toBe("b");
    expect(pickEntry(two, "b", fixed(0))?.id).toBe("a");
  });

  it("returns the single entry even when it was shown before", () => {
    expect(pickEntry([entry("a")], "a", fixed(0.5))?.id).toBe("a");
  });

  it("ignores unknown, empty and malformed after values", () => {
    for (const after of ["zzz", "", "../a", "a b"]) expect(list.map((item) => item.id)).toContain(pickEntry(list, after, fixed(0.2))?.id);
  });

  it("stays within the list for an out-of-range random value", () => {
    expect(pickEntry(list, undefined, fixed(1))?.id).toBe("c");
  });

  it("returns null for an empty list", () => {
    expect(pickEntry([], undefined, fixed(0))).toBeNull();
  });
});

describe("shioriView (SH-03)", () => {
  it("shows a Japanese original as is in ja, and the translation with the original in en", () => {
    const ja = shioriView(entry("a", "ja"), "ja");
    expect(ja).toMatchObject({ textLanguage: "ja", translated: false });
    expect(plainText(ja.era)).toBe("江戸時代");
    expect([plainText(ja.text), plainText(ja.author)]).toEqual(["原文a", "作者"]);
    expect(ja.text[0]).toEqual({ text: "原文", reading: "げんぶん" });
    const en = shioriView(entry("a", "ja"), "en");
    expect(en).toMatchObject({ text: [{ text: "translation a" }], textLanguage: "en", translated: true, original: { language: "ja" }, author: [{ text: "Author" }] });
    expect(plainText(en.original.text)).toBe("原文a");
  });

  it("shows an English original as is in en, and the translation in ja", () => {
    expect(shioriView(entry("b", "en"), "en")).toMatchObject({ text: [{ text: "original b" }], translated: false });
    const ja = shioriView(entry("b", "en"), "ja");
    expect(ja).toMatchObject({ textLanguage: "ja", translated: true, original: { language: "en", text: [{ text: "original b" }] } });
    expect(plainText(ja.text)).toBe("訳b");
  });

  it("carries only the words, author, work, era and original (SH-01, SH-11)", () => {
    expect(Object.keys(shioriView(entry("a"), "ja")).sort()).toEqual(["author", "era", "id", "original", "text", "textLanguage", "translated", "work"]);
  });
});

describe("threshold (SH-13)", () => {
  it("hides the page below the minimum and shows it from the minimum", () => {
    const many = Array.from({ length: SHIORI_MIN_ENTRIES }, (_, index) => entry(`e${index}`));
    expect(shioriAvailable(many.slice(1))).toBe(false);
    expect(shioriAvailable(many)).toBe(true);
  });
});

describe("no runtime AI, translation or post data (SH-05)", () => {
  // The DB is reached through viewer() (session and locale for the shell, read-only) and, since
  // ADR-004, through the shiori-backgrounds service for the list of enabled added backgrounds.
  // Those two modules (and the DB client they take) are the only exceptions. Direct imports only:
  // transitive ones are not traced, so the service's own imports are checked below.
  const forbidden = ["@/server/translation", "@/server/moderation", "@/server/ai", "@/server/repositories", "@/server/services", "@/server/db"];
  const allowed = ["@/server/services/shiori-backgrounds", "@/server/db/client"];
  const sources = (dir: string) =>
    readdirSync(dir)
      .filter((name) => /\.tsx?$/.test(name) && !name.endsWith(".test.ts"))
      .map((name) => path.join(dir, name));
  // Static (`from "x"`), side-effect (`import "x"`) and dynamic (`import("x")`) imports.
  const importsOf = (file: string) =>
    [...readFileSync(file, "utf8").matchAll(/(?:from\s+|import\s*\(?\s*)["']([^"']+)["']/g)].map((match) => match[1] ?? "");
  const under = (specifier: string, prefixes: string[]) => prefixes.some((prefix) => specifier === prefix || specifier.startsWith(`${prefix}/`));

  it("the shiori modules import none of them directly, apart from the backgrounds service", () => {
    const files = [...sources(path.resolve("src/app/shiori")), ...sources(path.resolve("src/shared/shiori"))];
    expect(files.length).toBeGreaterThanOrEqual(3);
    for (const file of files) {
      for (const specifier of importsOf(file)) {
        expect(under(specifier, forbidden) && !allowed.includes(specifier), `${file}: ${specifier}`).toBe(false);
      }
    }
  });

  it("the backgrounds service reaches no translation, moderation, AI or post module", () => {
    const service = path.resolve("src/server/services/shiori-backgrounds.ts");
    const permitted = ["@/server/repositories/shiori-backgrounds", "@/server/services/authorization", "@/server/shiori/convert", "@/server/errors"];
    for (const specifier of importsOf(service)) {
      if (!specifier.startsWith("@/server/")) continue;
      expect(permitted, `${service}: ${specifier}`).toContain(specifier);
    }
  });
});
