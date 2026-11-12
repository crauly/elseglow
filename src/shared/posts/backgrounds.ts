import manifest from "../../../kiroween_kiro_handoff_v1/asset-manifest.json";

/**
 * The 6 fixed post backgrounds. The SSOT is kiroween_kiro_handoff_v1/asset-manifest.json; the
 * database CHECK on posts.background_id lists the same ids (checked by a unit test). The image
 * files are unchanged copies served from public/backgrounds/<id>.png.
 */
export type BackgroundId = string & { readonly __brand: "BackgroundId" };

export type Background = {
  id: BackgroundId;
  labelJa: string;
  /** CSS background-position from the manifest (bg-morning is landscape: 68% center). */
  position: string;
  src: string;
};

export const BACKGROUNDS: readonly Background[] = manifest.background_selection.backgrounds.map((entry) => ({
  id: entry.id as BackgroundId,
  labelJa: entry.label_ja,
  position: entry.background_position,
  src: `/backgrounds/${entry.id}.png`,
}));

export const BACKGROUND_IDS: readonly BackgroundId[] = BACKGROUNDS.map((background) => background.id);

export function isBackgroundId(value: string): value is BackgroundId {
  return (BACKGROUND_IDS as readonly string[]).includes(value);
}

export function backgroundById(id: string): Background | undefined {
  return BACKGROUNDS.find((background) => background.id === id);
}
