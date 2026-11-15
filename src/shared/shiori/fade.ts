/**
 * Timing of the fade on 言の葉のしおり. The CSS animations in globals.css use the same values.
 * The words fade in on display; on "another", everything fades out before the next one is loaded.
 */
export const SHIORI_FADE_IN_MS = 700;
export const SHIORI_FADE_OUT_MS = 450;
/** Longest wait for the next background image before it is shown anyway. */
export const SHIORI_IMAGE_WAIT_MS = 2500;

type Click = { button: number; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean; defaultPrevented: boolean };

/**
 * Whether a click on the "another" link should fade out first. Middle clicks and clicks with a
 * modifier (new tab, new window, download) keep the browser's own behaviour.
 */
export const fadesBeforeLeaving = (click: Click): boolean =>
  !click.defaultPrevented && click.button === 0 && !click.metaKey && !click.ctrlKey && !click.shiftKey && !click.altKey;
