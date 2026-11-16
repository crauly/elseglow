import type { Language } from "@/shared/posts/api";
import type { ShioriEntry } from "./entries";
import { withoutRuby, type RubySegment } from "./ruby";

/**
 * One entry at random. `after` (the entry shown just before) is skipped when another entry
 * exists; an unknown or empty value is ignored. `random` returns a number in [0, 1).
 */
export function pickEntry(entries: readonly ShioriEntry[], after: string | undefined, random: () => number): ShioriEntry | null {
  const others = entries.filter((entry) => entry.id !== after);
  const pool = others.length > 0 ? others : entries;
  if (pool.length === 0) return null;
  const index = Math.min(pool.length - 1, Math.floor(random() * pool.length));
  return pool[index] ?? null;
}

export type ShioriView = {
  id: string;
  /** The words shown in the reader's language, and that text's language. */
  text: RubySegment[];
  textLanguage: Language;
  /** True when `text` is a translation; the original is then offered alongside. */
  translated: boolean;
  /** The original: its text, its BCP 47 language tag and, for right-to-left scripts, `dir`. */
  original: { text: RubySegment[]; language: string; dir?: "rtl" };
  author: RubySegment[];
  work: RubySegment[];
  era: RubySegment[];
};

type JapaneseOriginal = Extract<ShioriEntry, { original: { language: "ja" } }>;
type EnglishOriginal = Extract<ShioriEntry, { original: { language: "en" } }>;
const isJapaneseOriginal = (entry: ShioriEntry): entry is JapaneseOriginal => entry.original.language === "ja";
const isEnglishOriginal = (entry: ShioriEntry): entry is EnglishOriginal => entry.original.language === "en";

/** The Japanese and English texts of an entry (Japanese with readings, ruby.ts) and its original. */
function sides(entry: ShioriEntry): { ja: RubySegment[]; en: RubySegment[]; original: ShioriView["original"] } {
  if (isJapaneseOriginal(entry)) return { ja: entry.original.segments, en: withoutRuby(entry.translation), original: { text: entry.original.segments, language: "ja" } };
  if (isEnglishOriginal(entry)) {
    const en = withoutRuby(entry.original.text);
    return { ja: entry.translation, en, original: { text: en, language: "en" } };
  }
  const { language, text, dir } = entry.original;
  return { ja: entry.translation.ja, en: withoutRuby(entry.translation.en), original: { text: withoutRuby(text), language, ...(dir ? { dir } : {}) } };
}

/** What the page shows for one entry in one UI language (ADR-003 4.3, 4.4, "追記：原文の言語"). */
export function shioriView(entry: ShioriEntry, locale: Language): ShioriView {
  const text = sides(entry);
  const name = (value: ShioriEntry["author"]) => (locale === "ja" ? value.ja : withoutRuby(value.en));
  return {
    id: entry.id,
    text: text[locale],
    textLanguage: locale,
    translated: entry.original.language !== locale,
    original: text.original,
    author: name(entry.author),
    work: name(entry.work),
    era: name(entry.era),
  };
}

/**
 * The name of a language in the reader's language. Japanese and English come from the message
 * catalog; every other BCP 47 tag is named by the runtime's Unicode data (Intl.DisplayNames).
 */
export function languageName(tag: string, locale: Language, catalog: { ja: string; en: string }): string {
  if (tag === "ja" || tag === "en") return catalog[tag];
  try {
    return new Intl.DisplayNames([locale], { type: "language" }).of(new Intl.Locale(tag).baseName) ?? tag;
  } catch {
    // A tag the runtime cannot name still shows, as the tag itself, rather than breaking the page.
    return tag;
  }
}
