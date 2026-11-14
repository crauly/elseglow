import { z } from "zod";
import { LANGUAGES } from "@/shared/posts/api";

/**
 * 言の葉のしおり (ADR-003): words left by people of the past, chosen by the operator.
 * Static data only: no DB, no AI and no translation at request time. An entry is added only
 * after the user has checked the source, the translation and the rights basis (ADR-003 5.2–5.5).
 */
const text = z.string().trim().min(1);
const localized = z.strictObject({ ja: text, en: text });

export const shioriEntrySchema = z.strictObject({
  /** Stable, URL-safe id used by the "another" link. */
  id: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  /** The words as written, in Japanese or English only (ADR-003 4.4). */
  original: z.strictObject({ language: z.enum(LANGUAGES), text }),
  /** The words in the other UI language, checked against the original. */
  translation: text,
  author: localized,
  work: localized,
  /** A historical period, not a timestamp: ja the era name, en the era and century. */
  era: localized,
  record: z.strictObject({
    /** Where in the work: chapter, section, poem title or page. */
    locator: text,
    /** The edition the text was checked against. */
    edition: text,
    checkedOn: z.iso.date(),
    /** Why the original may be published: the author's death year and first publication. */
    rights: text,
    /** Who made the translation, and from which text. */
    translator: text,
  }),
});
export type ShioriEntry = z.infer<typeof shioriEntrySchema>;

/** Below this many entries the page and its link stay hidden (ADR-003 5.5, SH-13). */
export const SHIORI_MIN_ENTRIES = 10;

/** The entries approved by the user. Added only through a data PR the user merges. */
export const SHIORI_ENTRIES: readonly ShioriEntry[] = [];

export function shioriAvailable(entries: readonly ShioriEntry[] = SHIORI_ENTRIES): boolean {
  return entries.length >= SHIORI_MIN_ENTRIES;
}
