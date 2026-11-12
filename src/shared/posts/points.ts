/**
 * Expression budget for a post (AC04). The design leaves the per-language conversion to this
 * step; the rule chosen is in .kiro/specs/step-c/tasks.md "Decisions taken here":
 * a wide character (Han, Hiragana, Katakana, Hangul, full-width forms) costs 1 point, any other
 * character costs 1/3 point, counted per user-perceived character (grapheme cluster).
 * Integer units avoid floating point: 1 point = 3 units.
 */
export const UNITS_PER_POINT = 3;

const WIDE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\u3000-\u303F\uFF01-\uFF60\uFFE0-\uFFE6]/u;

/** Half-width katakana (U+FF61–U+FF9F) is narrow, although its script is Katakana. */
const HALF_WIDTH = /^[\uFF61-\uFF9F]/u;

const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });

/** The canonical form stored and counted: NFC, trimmed. */
export function normalizePostBody(text: string): string {
  return text.normalize("NFC").trim();
}

export function countUnits(text: string): number {
  let units = 0;
  for (const { segment } of segmenter.segment(text)) {
    units += WIDE.test(segment) && !HALF_WIDTH.test(segment) ? UNITS_PER_POINT : 1;
  }
  return units;
}

export type PointUsage = {
  usedUnits: number;
  limitUnits: number;
  /** Whole points left, rounded down, for display. Negative when over the limit. */
  remainingPoints: number;
  withinLimit: boolean;
};

/**
 * Storage bound of posts.body (CHECK char_length <= 1000, counted in code points). A text that
 * fits the point budget can still exceed it, e.g. many combining marks on few graphemes.
 */
export const MAX_STORED_CODE_POINTS = 1000;

export function pointUsage(text: string, limitPoints: number): PointUsage {
  const normalized = normalizePostBody(text);
  const usedUnits = countUnits(normalized);
  const limitUnits = limitPoints * UNITS_PER_POINT;
  return {
    usedUnits,
    limitUnits,
    remainingPoints: Math.floor((limitUnits - usedUnits) / UNITS_PER_POINT),
    withinLimit: usedUnits <= limitUnits && [...normalized].length <= MAX_STORED_CODE_POINTS,
  };
}
