import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SHIORI_FADE_IN_MS, SHIORI_FADE_OUT_MS, fadesBeforeLeaving } from "./fade";

const plain = { button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, defaultPrevented: false };

describe("fade before the next word", () => {
  it("fades out on a plain click only", () => {
    expect(fadesBeforeLeaving(plain)).toBe(true);
    for (const change of [{ button: 1 }, { metaKey: true }, { ctrlKey: true }, { shiftKey: true }, { altKey: true }, { defaultPrevented: true }]) {
      expect(fadesBeforeLeaving({ ...plain, ...change })).toBe(false);
    }
  });
  it("uses the same timings in CSS and turns the animation off for reduced motion", () => {
    const css = readFileSync("src/app/globals.css", "utf8");
    expect(css).toMatch(new RegExp(`\\.shiori-fade-in \\{\\s*animation: shiori-fade-in ${SHIORI_FADE_IN_MS}ms`));
    expect(css).toMatch(new RegExp(`\\.shiori-fade-out \\{\\s*animation: shiori-fade-out ${SHIORI_FADE_OUT_MS}ms`));
    expect(css).toMatch(/prefers-reduced-motion: reduce\)\s*\{\s*\.shiori-fade-in,\s*\.shiori-fade-out\s*\{\s*animation: none;/);
  });
});
