import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { MESSAGES } from "@/shared/i18n/messages";
import {
  BUILT_IN_SHIORI_BACKGROUNDS,
  SHIORI_BACKING,
  SHIORI_BACKING_OPACITY,
  SHIORI_TEXT_COLORS,
  builtInBackgrounds,
  pickBackground,
} from "./backgrounds";

const fixed = (value: number) => () => value;

describe("pickBackground (SB-01)", () => {
  const candidates = builtInBackgrounds();

  it("maps the random value onto the candidates", () => {
    expect(pickBackground(candidates, fixed(0))?.id).toBe("shiori-wildflowers");
    expect(pickBackground(candidates, fixed(0.999))?.id).toBe("shiori-autumn-dusk");
    expect(pickBackground(candidates, fixed(1))?.id).toBe("shiori-autumn-dusk");
  });

  it("can pick every candidate", () => {
    const seen = new Set(candidates.map((_, index) => pickBackground(candidates, fixed((index + 0.5) / candidates.length))?.id));
    expect(seen.size).toBe(candidates.length);
  });

  it("returns null without candidates", () => {
    expect(pickBackground([], fixed(0))).toBeNull();
  });
});

describe("built-in backgrounds (SB-05)", () => {
  const checksums = new Map(
    readFileSync("design/CHECKSUMS.sha256", "utf8")
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => {
        const [hash, path] = line.split(/\s+/);
        return [path, hash] as const;
      }),
  );

  it("lists five backgrounds, one per original", () => {
    expect(BUILT_IN_SHIORI_BACKGROUNDS).toHaveLength(5);
    expect(new Set(BUILT_IN_SHIORI_BACKGROUNDS.map((b) => b.id)).size).toBe(5);
    expect(BUILT_IN_SHIORI_BACKGROUNDS.map((b) => `assets/shiori-backgrounds/${b.original}`).sort()).toEqual([...checksums.keys()].sort());
  });

  it.each(BUILT_IN_SHIORI_BACKGROUNDS)("keeps $original unchanged and serves a faithful copy as $id.webp", async ({ id, original }) => {
    const source = readFileSync(`design/assets/shiori-backgrounds/${original}`);
    expect(createHash("sha256").update(source).digest("hex")).toBe(checksums.get(`assets/shiori-backgrounds/${original}`));

    const copyPath = `public/shiori/${id}.webp`;
    const [a, b] = await Promise.all([
      sharp(source).removeAlpha().raw().toBuffer({ resolveWithObject: true }),
      sharp(copyPath).removeAlpha().raw().toBuffer({ resolveWithObject: true }),
    ]);
    expect((await sharp(copyPath).metadata()).format).toBe("webp");
    expect([b.info.width, b.info.height]).toEqual([a.info.width, a.info.height]);
    let sum = 0;
    for (let i = 0; i < a.data.length; i++) sum += Math.abs((a.data[i] ?? 0) - (b.data[i] ?? 0));
    expect(sum / a.data.length).toBeLessThanOrEqual(3);
  }, 30_000);
});

describe("readability on any background (SB-03)", () => {
  const luminance = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
  };
  const contrast = (a: string, b: string) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05);
  };
  // Tailwind 4 stone palette, sRGB approximations of the oklch values.
  const STONE = { "text-stone-800": "#292524", "text-stone-700": "#44403b", "text-stone-600": "#57534d" } as const;

  it("uses a backing of at least 85% white", () => {
    expect(SHIORI_BACKING).toBe(`bg-white/${Math.round(SHIORI_BACKING_OPACITY * 100)}`);
    expect(SHIORI_BACKING_OPACITY).toBeGreaterThanOrEqual(0.85);
  });

  it.each(SHIORI_TEXT_COLORS)("keeps %s at 4.5:1 or more even over black", (color) => {
    const level = Math.round(255 * SHIORI_BACKING_OPACITY).toString(16).padStart(2, "0");
    expect(contrast(STONE[color], `#${level}${level}${level}`)).toBeGreaterThanOrEqual(4.5);
  });

  it("has no text colour on the page outside the allowed set", () => {
    // The page and the client stage that holds the background and the "another" button.
    const page = ["src/app/shiori/page.tsx", "src/app/shiori/shiori-stage.tsx"].map((file) => readFileSync(file, "utf8")).join("\n");
    // Any palette colour with a shade, white or black, optionally with an opacity. Sizes and alignment do not match.
    const colors = new Set([...page.matchAll(/\btext-(?:[a-z]+-\d{2,3}|white|black)(?:\/\d+)?\b/g)].map((m) => m[0]));
    expect(colors.size).toBeGreaterThan(0);
    // White only on the green "another" button (5.36:1, ADR-004 4.3).
    const allowed: readonly string[] = [...SHIORI_TEXT_COLORS, "text-white"];
    for (const color of colors) expect(allowed).toContain(color);
    expect([...page.matchAll(/\btext-white\b/g)]).toHaveLength(1);
    expect(page).toMatch(/bg-emerald-700[^"]*text-white/);
  });
});

describe("title (SB-04)", () => {
  it.each(["ja", "en"] as const)("shows Leaves of Words above 言の葉のしおり in %s", (locale) => {
    expect(MESSAGES[locale].shioriTitleEn).toBe("Leaves of Words");
    expect(MESSAGES[locale].shioriTitleJa).toBe("言の葉のしおり");
  });
  it("renders the English line first, inside the page heading", () => {
    const page = readFileSync("src/app/shiori/page.tsx", "utf8");
    const heading = page.slice(page.indexOf("<h1"), page.indexOf("</h1>"));
    expect(heading.indexOf('"shioriTitleEn"')).toBeGreaterThan(-1);
    expect(heading.indexOf('"shioriTitleEn"')).toBeLessThan(heading.indexOf('"shioriTitleJa"'));
  });
});
