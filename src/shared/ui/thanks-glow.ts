/**
 * The light shown once after a thank-you the server accepted (204). Until a finished animation is
 * delivered this stays null and the built-in CSS light is used.
 *
 * To use a delivered animation, put the file under `public/animations/` and set it here, for
 * example `{ src: "/animations/thanks-glow.webm", type: "video/webm" }`. Format, size and playback
 * are finalised when the asset exists. This is a code constant on purpose: no CMS, database or
 * admin setting is involved, and changing it goes through the normal PR.
 */
export type ThanksGlowAsset = {
  /** Path under /public. */
  src: string;
  /** MIME type of the file, e.g. video/webm or video/mp4. */
  type: string;
  /** Display size in CSS pixels (square). */
  size?: number;
};

export const THANKS_GLOW_ASSET: ThanksGlowAsset | null = null;
