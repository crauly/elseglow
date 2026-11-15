import builtIn from "./backgrounds.json";

/**
 * Backgrounds of 言の葉のしおり (ADR-004). The 5 built-in ones are delivery copies of the
 * originals in design/assets/shiori-backgrounds/: same size, WebP quality 85, produced by
 * scripts/shiori-backgrounds.mjs. Backgrounds are decorative and carry no alt text.
 */
export type ShioriBackground = {
  id: string;
  /** URL of the image. */
  src: string;
};

/** The built-in list. SSOT: backgrounds.json, also read by scripts/shiori-backgrounds.mjs. */
export const BUILT_IN_SHIORI_BACKGROUNDS: readonly { id: string; original: string }[] = builtIn;

export const builtInBackgrounds = (): ShioriBackground[] =>
  BUILT_IN_SHIORI_BACKGROUNDS.map(({ id }) => ({ id, src: `/shiori/${id}.webp` }));

/**
 * One background at random, independent of the word (ADR-004 4.4). Repeats are allowed.
 * `random` returns a number in [0, 1).
 */
export function pickBackground(candidates: readonly ShioriBackground[], random: () => number): ShioriBackground | null {
  if (candidates.length === 0) return null;
  const index = Math.min(candidates.length - 1, Math.floor(random() * candidates.length));
  return candidates[index] ?? null;
}

/**
 * Readability on any background (ADR-004 4.3): every text sits on a white backing of at least
 * 85% opacity, in stone-600 or darker. Worst case (black behind the backing) is #D9D9D9, where
 * stone-600 gives 5.41:1. The page uses these class names; a unit test checks the values.
 */
export const SHIORI_BACKING_OPACITY = 0.85;
export const SHIORI_BACKING = "bg-white/85";
export const SHIORI_TEXT_COLORS = ["text-stone-800", "text-stone-700", "text-stone-600"] as const;
