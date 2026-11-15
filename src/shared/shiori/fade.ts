/**
 * Timing of the fade on 言の葉のしおり. The CSS animations in globals.css use the same values.
 * The words fade in on display; on "another", everything fades out before the next one is loaded.
 */
export const SHIORI_FADE_IN_MS = 700;
export const SHIORI_FADE_OUT_MS = 450;
/** Longest wait for the next background image before it is shown anyway. */
export const SHIORI_IMAGE_WAIT_MS = 2500;
/** If the next page has not arrived by then, the current one fades back in and can be used again. */
export const SHIORI_NAVIGATION_TIMEOUT_MS = 8000;

type Click = { button: number; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean; defaultPrevented: boolean };

/**
 * Whether a click on the "another" link should fade out first. Middle clicks and clicks with a
 * modifier (new tab, new window, download) keep the browser's own behaviour.
 */
export const fadesBeforeLeaving = (click: Click): boolean =>
  !click.defaultPrevented && click.button === 0 && !click.metaKey && !click.ctrlKey && !click.shiftKey && !click.altKey;

type Timers = { set: (run: () => void, ms: number) => number; clear: (id: number) => void };

/**
 * The leave sequence: after the fade-out, navigate; if nothing replaces the page within the
 * timeout, recover. `cancel` stops whatever is pending, for an unmount, another link or Back.
 */
export function leaveAfterFade(navigate: () => void, recover: () => void, timers: Timers): { cancel: () => void } {
  let pending: number | null = timers.set(() => {
    navigate();
    pending = timers.set(() => {
      pending = null;
      recover();
    }, SHIORI_NAVIGATION_TIMEOUT_MS);
  }, SHIORI_FADE_OUT_MS);
  return {
    cancel: () => {
      if (pending !== null) timers.clear(pending);
      pending = null;
    },
  };
}
