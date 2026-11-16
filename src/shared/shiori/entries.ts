import { z } from "zod";
import approved from "../../../content/shiori/approved.json";
import { rubyTextSchema } from "./ruby";

/**
 * 言の葉のしおり (ADR-003): words left by people of the past, chosen by the operator.
 * Static data only: no DB, no AI and no translation at request time. An entry is added only
 * after the user has checked the source, the translation and the rights basis (ADR-003 5.2–5.5).
 */
const text = z.string().trim().min(1);
/** Names and eras: in Japanese with readings (ruby.ts), in English plain text. */
const name = z.strictObject({ ja: rubyTextSchema, en: text });

const common = {
  /** Stable, URL-safe id used by the "another" link. */
  id: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  author: name,
  work: name,
  /** A historical period, not a timestamp: ja the era name (with readings), en the era and century. */
  era: name,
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
    /**
     * How the translations were checked against the original, and any reference edition or
     * dictionary used ("追記：原文の言語"). Required when the original is neither Japanese nor English.
     */
    translationCheck: text.optional(),
  }),
};

/**
 * A canonical BCP 47 tag other than ja and en, e.g. zh, fr, la, grc, zh-Hant (ADR-003 "追記：原文の言語").
 * Only language, script, region and variant: extension and private-use parts (-u-, -t-, -x-) say
 * nothing about the language of the words and cannot be named for the reader.
 */
export const otherLanguageSchema = z.string().refine((tag) => {
  if (tag === "ja" || tag === "en") return false;
  try {
    return Intl.getCanonicalLocales(tag)[0] === tag && new Intl.Locale(tag).baseName === tag;
  } catch {
    return false;
  }
}, "a canonical BCP 47 language tag other than ja and en, without extensions");

/**
 * The words as written and their translations into the UI languages (ADR-003 4.4 and "追記：原文の言語").
 * Japanese is always stored as ruby segments, and no text is stored twice:
 * - a Japanese original carries the English translation;
 * - an English original carries the Japanese translation;
 * - an original in any other language carries both translations, made directly from it, and the
 *   record says how they were checked. `dir` marks a right-to-left script.
 */
export const shioriEntrySchema = z.union([
  z.strictObject({ ...common, original: z.strictObject({ language: z.literal("ja"), segments: rubyTextSchema }), translation: text }),
  z.strictObject({ ...common, original: z.strictObject({ language: z.literal("en"), text }), translation: rubyTextSchema }),
  z.strictObject({
    ...common,
    original: z.strictObject({ language: otherLanguageSchema, text, dir: z.literal("rtl").optional() }),
    translation: z.strictObject({ ja: rubyTextSchema, en: text }),
    record: common.record.extend({ translationCheck: text }),
  }),
]);
export type ShioriEntry = z.infer<typeof shioriEntrySchema>;

/** Below this many entries the page and its link stay hidden (ADR-003 5.5, SH-13). */
export const SHIORI_MIN_ENTRIES = 10;

/**
 * Published entries, from content/shiori/approved.json. Entries are added there only through a data
 * PR that the user checks and approves (ADR-003 5.5); candidates live in content/shiori/candidates.json,
 * which the app never reads. The file is validated on load, so a malformed entry is never shown.
 * Each original was compared character by character with the edition in `record.edition` on
 * `record.checkedOn`; translations are Elseglow's own (ADR-003 5.3).
 */
export const SHIORI_ENTRIES: readonly ShioriEntry[] = parseShioriEntries(approved);

/** Validates a content file: every entry passes the schema and ids are unique. */
export function parseShioriEntries(data: unknown): ShioriEntry[] {
  const entries = z.array(shioriEntrySchema).parse(data);
  const ids = new Set<string>();
  for (const entry of entries) {
    if (ids.has(entry.id)) throw new Error(`Duplicate shiori entry id: ${entry.id}`);
    ids.add(entry.id);
  }
  return entries;
}

export function shioriAvailable(entries: readonly ShioriEntry[] = SHIORI_ENTRIES): boolean {
  return entries.length >= SHIORI_MIN_ENTRIES;
}
