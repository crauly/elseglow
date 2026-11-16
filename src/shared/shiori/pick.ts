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
  original: { text: RubySegment[]; language: Language };
  author: RubySegment[];
  work: RubySegment[];
  era: RubySegment[];
};

type JapaneseOriginal = Extract<ShioriEntry, { original: { language: "ja" } }>;
const isJapaneseOriginal = (entry: ShioriEntry): entry is JapaneseOriginal => entry.original.language === "ja";

/** The Japanese and English sides of an entry, Japanese with readings (ruby.ts). */
function sides(entry: ShioriEntry): { ja: RubySegment[]; en: RubySegment[] } {
  if (isJapaneseOriginal(entry)) return { ja: entry.original.segments, en: withoutRuby(entry.translation) };
  return { ja: entry.translation, en: withoutRuby(entry.original.text) };
}

/** What the page shows for one entry in one UI language (ADR-003 4.3, 4.4). */
export function shioriView(entry: ShioriEntry, locale: Language): ShioriView {
  const translated = entry.original.language !== locale;
  const text = sides(entry);
  const name = (value: ShioriEntry["author"]) => (locale === "ja" ? value.ja : withoutRuby(value.en));
  return {
    id: entry.id,
    text: text[locale],
    textLanguage: locale,
    translated,
    original: { text: text[entry.original.language], language: entry.original.language },
    author: name(entry.author),
    work: name(entry.work),
    era: name(entry.era),
  };
}
