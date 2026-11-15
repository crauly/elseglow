import { z } from "zod";

/**
 * Japanese text of 言の葉のしおり with readings (user decision, 2026-11-16). The text is stored only
 * as segments; joined, the segments are the text. Every run of kanji carries a reading in
 * hiragana; kana, punctuation and line breaks carry none. Shown with HTML <ruby> and <rt>.
 */
export type RubySegment = { text: string; reading?: string };

/** Kanji, including the iteration mark 々 and the small ヶ and 〆 used inside kanji words. */
const KANJI = /[\p{Script=Han}々〆ヶ]/u;
const ALL_KANJI = /^[\p{Script=Han}々〆ヶ]+$/u;
const HIRAGANA = /^[\p{Script=Hiragana}ー]+$/u;

export const hasKanji = (value: string): boolean => KANJI.test(value);

/** Why a segment list breaks the rules, or null. Used by the schema and by the tests. */
export function rubyProblem(segments: readonly RubySegment[]): string | null {
  for (const [index, { text, reading }] of segments.entries()) {
    const where = `segment ${index} "${text}"`;
    if (text.length === 0) return `${where}: empty text`;
    if (reading === undefined) {
      if (hasKanji(text)) return `${where}: kanji without a reading`;
      continue;
    }
    if (!ALL_KANJI.test(text)) return `${where}: a reading may only sit on kanji`;
    if (!HIRAGANA.test(reading)) return `${where}: the reading must be hiragana`;
  }
  // Readings may follow each other (又|旅人|也); plain text is one segment between them.
  for (let index = 1; index < segments.length; index++) {
    if (segments[index]?.reading === undefined && segments[index - 1]?.reading === undefined) {
      return `segment ${index} "${segments[index]?.text}": plain segments must be joined`;
    }
  }
  return null;
}

const segmentSchema = z.strictObject({ text: z.string().min(1), reading: z.string().min(1).optional() });

export const rubyTextSchema = z
  .array(segmentSchema)
  .min(1)
  .superRefine((segments, context) => {
    const problem = rubyProblem(segments);
    if (problem) context.addIssue({ code: "custom", message: problem });
  });

/** The text itself. */
export const plainText = (segments: readonly RubySegment[]): string => segments.map((segment) => segment.text).join("");

/** English text in the same shape, so the page renders every field one way. */
export const withoutRuby = (text: string): RubySegment[] => [{ text }];
