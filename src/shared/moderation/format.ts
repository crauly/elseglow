/**
 * Deterministic format checks before any AI review (AC05, TD v0.2 §1). They only report; the
 * text is never changed or cleared. Ordinary punctuation, brackets around words and the marks
 * a language needs pass.
 */
export const FORMAT_RULES = ["format_emoji", "format_kaomoji", "format_link"] as const;
export type FormatRule = (typeof FORMAT_RULES)[number];

// Pictographs, flags (regional indicator pairs), keycaps and the emoji presentation selector.
const EMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20E3|\uFE0F/u;

// Characters that make up faces: symbols, punctuation, face letters from Cyrillic and Greek,
// and the kana commonly used as mouths or eyes. Letters of words are not in this set.
const FACE_PART = String.raw`[\p{P}\p{S}\p{Z}\u0400-\u04FF\u0370-\u03FFω゜ﾟ∀ｰー・ノヽつっ灬益皿Дд]`;
// A bracketed group of two or more face parts, e.g. (^_^) （＾▽＾） (；´Д｀) (*´ω｀*)
const BRACKETED_FACE = new RegExp(String.raw`[(（]${FACE_PART}{2,}[)）]`, "u");
// Frequent unbracketed forms.
const BARE_FACE = /(^|[^\p{L}\p{N}])(\^\^|\^_\^|\^o\^|orz|OTL|m\(_ _\)m|:-?\)|:-?\(|;-?\)|:D|XD|T_T|T T|><)($|[^\p{L}\p{N}])/u;

const URL = /\b(?:https?:\/\/|www\.)\S+/iu;
const EMAIL = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/u;
const DOMAIN = /\b[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.(?:com|net|org|jp|co\.jp|ne\.jp|io|app|dev|info|biz|me|tv|xyz|ly|gl|be|to|link|site|online|shop)\b/iu;

/** The format rules the text breaks, in a fixed order; empty when it passes. */
export function checkFormat(text: string): FormatRule[] {
  const found: FormatRule[] = [];
  if (EMOJI.test(text)) found.push("format_emoji");
  if (BRACKETED_FACE.test(text) || BARE_FACE.test(text)) found.push("format_kaomoji");
  if (URL.test(text) || EMAIL.test(text) || DOMAIN.test(text)) found.push("format_link");
  return found;
}
