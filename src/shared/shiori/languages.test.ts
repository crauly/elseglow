import { describe, expect, it } from "vitest";
import { shioriEntrySchema } from "./entries";
import { languageName, shioriView } from "./pick";
import { plainText } from "./ruby";

// Originals in languages other than Japanese and English (ADR-003 "追記：原文の言語").
const names = { author: { ja: [{ text: "作者", reading: "さくしゃ" }], en: "Author" }, work: { ja: [{ text: "作品", reading: "さくひん" }], en: "Work" }, era: { ja: [{ text: "古代", reading: "こだい" }], en: "Antiquity" } };
const record = { locator: "1", edition: "edition", checkedOn: "2026-11-16", rights: "public domain", translator: "Elseglow" };
const other = (language: string, extra: Record<string, unknown> = {}) => ({
  id: `o-${language.toLowerCase()}`,
  ...names,
  original: { language, text: "Lux in tenebris", ...extra },
  translation: { ja: [{ text: "闇", reading: "やみ" }, { text: "のなかの" }, { text: "光", reading: "ひかり" }], en: "Light in the darkness" },
  record: { ...record, translationCheck: "Checked against a public-domain edition" },
});
const parse = (value: unknown) => shioriEntrySchema.safeParse(value);

describe("schema for other-language originals", () => {
  it.each(["la", "fr", "zh", "zh-Hant", "grc", "ar"])("accepts the canonical tag %s", (tag) => {
    expect(parse(other(tag)).success).toBe(true);
  });
  it.each(["ja", "en", "LA", "zh_TW", "zh-hant", "not a tag", "", "fr-x-test", "ar-u-nu-latn", "la-t-en"])("refuses %j", (tag) => {
    expect(parse(other(tag)).success).toBe(false);
  });
  it("needs both translations, Japanese with readings", () => {
    expect(parse({ ...other("la"), translation: { ja: [{ text: "闇", reading: "やみ" }] } }).success).toBe(false);
    expect(parse({ ...other("la"), translation: { ja: [{ text: "闇の光" }], en: "Light" } }).success).toBe(false);
    expect(parse({ ...other("la"), translation: "Light in the darkness" }).success).toBe(false);
  });
  it("needs the check method in the record", () => {
    const withoutCheck: Partial<ReturnType<typeof other>["record"]> = { ...other("la").record };
    delete withoutCheck.translationCheck;
    expect(parse({ ...other("la"), record: withoutCheck }).success).toBe(false);
  });
  it("accepts dir rtl only, and no readings on the original", () => {
    expect(parse(other("ar", { dir: "rtl" })).success).toBe(true);
    expect(parse(other("ar", { dir: "ltr" })).success).toBe(false);
    expect(parse({ ...other("zh"), original: { language: "zh", segments: [{ text: "光", reading: "ひかり" }] } }).success).toBe(false);
  });
  it("leaves the Japanese and English shapes as they were", () => {
    const ja = { id: "j", ...names, record, original: { language: "ja", segments: [{ text: "光", reading: "ひかり" }] }, translation: "Light" };
    expect(parse(ja).success).toBe(true);
    expect(parse({ ...ja, translation: { ja: [{ text: "光", reading: "ひかり" }], en: "Light" } }).success).toBe(false);
  });
});

describe("display of other-language originals", () => {
  const entry = shioriEntrySchema.parse(other("la"));
  it("shows a translation in both UI languages and offers the original with its tag", () => {
    const ja = shioriView(entry, "ja");
    expect(ja).toMatchObject({ textLanguage: "ja", translated: true, original: { language: "la", text: [{ text: "Lux in tenebris" }] } });
    expect(plainText(ja.text)).toBe("闇のなかの光");
    const en = shioriView(entry, "en");
    expect(en).toMatchObject({ textLanguage: "en", translated: true, text: [{ text: "Light in the darkness" }] });
    expect(en.original.dir).toBeUndefined();
  });
  it("carries dir for a right-to-left original", () => {
    expect(shioriView(shioriEntrySchema.parse(other("ar", { dir: "rtl" })), "ja").original.dir).toBe("rtl");
  });
  it("names the language in the reader's language", () => {
    const catalog = { ja: "日本語", en: "英語" };
    expect(languageName("ja", "ja", catalog)).toBe("日本語");
    expect(languageName("la", "ja", catalog)).toBe("ラテン語");
    expect(languageName("la", "en", { ja: "Japanese", en: "English" })).toBe("Latin");
    expect(languageName("zh-Hant", "en", { ja: "Japanese", en: "English" })).toBe("Traditional Chinese");
    // Never throws, even for a tag the schema would refuse.
    expect(languageName("ar-u-nu-latn", "en", { ja: "Japanese", en: "English" })).toBe("Arabic");
    expect(languageName("not a tag", "en", { ja: "Japanese", en: "English" })).toBe("not a tag");
  });
});
