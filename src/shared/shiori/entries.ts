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
  }),
};

/**
 * The words as written, in Japanese or English only (ADR-003 4.4), and their translation into the
 * other UI language. Whichever side is Japanese is stored as ruby segments, never twice.
 */
export const shioriEntrySchema = z.union([
  z.strictObject({ ...common, original: z.strictObject({ language: z.literal("ja"), segments: rubyTextSchema }), translation: text }),
  z.strictObject({ ...common, original: z.strictObject({ language: z.literal("en"), text }), translation: rubyTextSchema }),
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
