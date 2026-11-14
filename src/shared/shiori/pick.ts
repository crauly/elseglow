import type { Language } from "@/shared/posts/api";
import type { ShioriEntry } from "./entries";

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
  text: string;
  textLanguage: Language;
  /** True when `text` is a translation; the original is then offered alongside. */
  translated: boolean;
  original: { text: string; language: Language };
  author: string;
  work: string;
  era: string;
};

/** What the page shows for one entry in one UI language (ADR-003 4.3, 4.4). */
export function shioriView(entry: ShioriEntry, locale: Language): ShioriView {
  const translated = entry.original.language !== locale;
  return {
    id: entry.id,
    text: translated ? entry.translation : entry.original.text,
    textLanguage: locale,
    translated,
    original: entry.original,
    author: entry.author[locale],
    work: entry.work[locale],
    era: entry.era[locale],
  };
}
