import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { SHIORI_FADE_IN_MS, SHIORI_FADE_OUT_MS, SHIORI_NAVIGATION_TIMEOUT_MS, fadesBeforeLeaving, leaveAfterFade } from "./fade";

const plain = { button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, defaultPrevented: false };

describe("fade before the next word", () => {
  it("fades out on a plain click only", () => {
    expect(fadesBeforeLeaving(plain)).toBe(true);
    for (const change of [{ button: 1 }, { metaKey: true }, { ctrlKey: true }, { shiftKey: true }, { altKey: true }, { defaultPrevented: true }]) {
      expect(fadesBeforeLeaving({ ...plain, ...change })).toBe(false);
    }
  });
  it("navigates after the fade-out, and recovers if nothing replaces the page", () => {
    vi.useFakeTimers();
    try {
      const timers = { set: (run: () => void, ms: number) => Number(setTimeout(run, ms)), clear: (id: number) => clearTimeout(id) };
      const navigate = vi.fn();
      const recover = vi.fn();
      leaveAfterFade(navigate, recover, timers);
      vi.advanceTimersByTime(SHIORI_FADE_OUT_MS - 1);
      expect(navigate).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(navigate).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(SHIORI_NAVIGATION_TIMEOUT_MS - 1);
      expect(recover).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(recover).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
  it("does nothing once cancelled: during the fade-out, or while waiting for the next page", () => {
    vi.useFakeTimers();
    try {
      const timers = { set: (run: () => void, ms: number) => Number(setTimeout(run, ms)), clear: (id: number) => clearTimeout(id) };
      const early = { navigate: vi.fn(), recover: vi.fn() };
      leaveAfterFade(early.navigate, early.recover, timers).cancel();
      vi.advanceTimersByTime(SHIORI_FADE_OUT_MS + SHIORI_NAVIGATION_TIMEOUT_MS);
      expect(early.navigate).not.toHaveBeenCalled();
      expect(early.recover).not.toHaveBeenCalled();
      const late = { navigate: vi.fn(), recover: vi.fn() };
      const leave = leaveAfterFade(late.navigate, late.recover, timers);
      vi.advanceTimersByTime(SHIORI_FADE_OUT_MS);
      leave.cancel();
      vi.advanceTimersByTime(SHIORI_NAVIGATION_TIMEOUT_MS);
      expect(late.navigate).toHaveBeenCalledTimes(1);
      expect(late.recover).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
  it("defines the Tailwind animations with the same timings, and the stage turns them off for reduced motion", () => {
    const css = readFileSync("src/app/globals.css", "utf8");
    expect(css).toMatch(new RegExp(`--animate-shiori-fade-in: shiori-fade-in ${SHIORI_FADE_IN_MS}ms`));
    expect(css).toMatch(new RegExp(`--animate-shiori-fade-out: shiori-fade-out ${SHIORI_FADE_OUT_MS}ms`));
    // Only the theme definition: no hand-written classes or media queries for the fade.
    expect(css).not.toMatch(/\.shiori-fade|prefers-reduced-motion/);
    const stage = readFileSync("src/app/shiori/shiori-stage.tsx", "utf8");
    expect(stage).toMatch(/motion-reduce:animate-none/);
    expect(stage).toMatch(/animate-shiori-fade-in/);
    expect(stage).toMatch(/animate-shiori-fade-out/);
    expect(stage).not.toMatch(/<style>/);
  });
});
