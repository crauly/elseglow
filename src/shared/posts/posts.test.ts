import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { POST_STATUSES } from "./api";
import { BACKGROUND_IDS, BACKGROUNDS } from "./backgrounds";
import { countUnits, normalizePostBody, pointUsage } from "./points";

describe("point counting (step C decision)", () => {
  it("counts 30 Japanese characters as 30 points", () => {
    const text = "あ".repeat(30);
    expect(pointUsage(text, 30)).toMatchObject({ remainingPoints: 0, withinLimit: true });
    expect(pointUsage(`${text}い`, 30).withinLimit).toBe(false);
  });

  it("counts Latin characters, spaces and punctuation as a third of a point", () => {
    const text = "a".repeat(90);
    expect(pointUsage(text, 30)).toMatchObject({ usedUnits: 90, withinLimit: true, remainingPoints: 0 });
    expect(pointUsage(`${text}.`, 30).withinLimit).toBe(false);
    expect(pointUsage("Hello, world", 30).remainingPoints).toBe(26);
  });

  it("treats kanji, kana, hangul and full-width forms as wide", () => {
    expect(countUnits("漢カなＡ。한")).toBe(18);
    expect(countUnits("ｱ")).toBe(1); // half-width katakana is narrow
  });

  it("counts a combined character once", () => {
    expect(countUnits("e\u0301")).toBe(1);
    expect(countUnits("か\u3099")).toBe(3);
  });

  it("normalizes to NFC and trims before counting", () => {
    expect(normalizePostBody("  e\u0301 \n")).toBe("é");
    expect(pointUsage("   ", 30).usedUnits).toBe(0);
  });

  it("refuses a text that fits the points but not the 1000-code-point storage bound", () => {
    const text = ("x" + "\u0301".repeat(12)).repeat(80);
    expect(countUnits(normalizePostBody(text))).toBe(80);
    expect(pointUsage(text, 30).withinLimit).toBe(false);
  });

  it("follows the configured limit", () => {
    expect(pointUsage("あ".repeat(31), 40).withinLimit).toBe(true);
  });
});

describe("background labels", () => {
  it("exist in both catalogs for every background", async () => {
    const { MESSAGES, backgroundLabelKey } = await import("@/shared/i18n/messages");
    for (const id of BACKGROUND_IDS) {
      expect(MESSAGES.ja[backgroundLabelKey(id)], id).toBeTruthy();
      expect(MESSAGES.en[backgroundLabelKey(id)], id).toBeTruthy();
    }
  });
});

describe("post statuses", () => {
  it("are the same 6 states as the DB CHECK", () => {
    const migration = readFileSync("db/migrations/0003_posts.sql", "utf8");
    const checked = /status in \(\s*([^)]*)\)/.exec(migration)?.[1]?.match(/'[^']+'/g)?.map((value) => value.slice(1, -1));
    expect(checked).toEqual([...POST_STATUSES]);
  });
});

describe("backgrounds", () => {
  it("are the 6 ids of the asset manifest, in the same order as the DB CHECK", () => {
    const migration = readFileSync("db/migrations/0003_posts.sql", "utf8");
    const checked = /background_id in \(([^)]*)\)/.exec(migration)?.[1]?.match(/'[^']+'/g)?.map((id) => id.slice(1, -1));
    expect(BACKGROUND_IDS).toEqual(["bg-sakura", "bg-morning", "bg-sunlight", "bg-fresh-green", "bg-blue-sky", "bg-evening"]);
    expect(checked).toEqual([...BACKGROUND_IDS]);
  });

  it("keeps the morning background at 68% center as the manifest says", () => {
    expect(BACKGROUNDS.find((background) => background.id === "bg-morning")?.position).toBe("68% center");
  });

  it("serves unchanged copies of the approved images", () => {
    const checksums = new Map(
      readFileSync("kiroween_kiro_handoff_v1/CHECKSUMS.sha256", "utf8")
        .split(/\r?\n/)
        .filter(Boolean)
        .map((line) => {
          const [hash, path] = line.split(/\s+/);
          return [path, hash] as const;
        }),
    );
    for (const background of BACKGROUNDS) {
      const served = readFileSync(`public${background.src}`);
      const digest = createHash("sha256").update(served).digest("hex");
      expect(digest, background.id).toBe(checksums.get(`assets/post-backgrounds/${background.id}.png`));
    }
    // The app icon "やさしいつながり": the provided resized PNGs, served unchanged (README-ICON.md).
    for (const size of [16, 32, 48, 180, 192, 512]) {
      const digest = createHash("sha256").update(readFileSync(`public/icons/icon-${size}.png`)).digest("hex");
      expect(digest, `icon-${size}`).toBe(checksums.get(`assets/app-icon/icon-${size}.png`));
    }
  });
});
