import { describe, expect, it } from "vitest";
import { checkFormat } from "@/shared/moderation/format";
import { BACKGROUND_IDS } from "./backgrounds";
import { SAMPLE_POSTS, shuffledSamples } from "./samples";

describe("sample posts for 日々の灯り", () => {
  it("are 8 texts in ja and en over all 6 backgrounds, each with a translation, within the format rules", () => {
    expect(SAMPLE_POSTS).toHaveLength(8);
    expect(new Set(SAMPLE_POSTS.map((entry) => entry.language))).toEqual(new Set(["ja", "en"]));
    expect(new Set(SAMPLE_POSTS.map((entry) => entry.backgroundId))).toEqual(new Set(BACKGROUND_IDS));
    for (const entry of SAMPLE_POSTS) {
      expect(checkFormat(entry.body)).toEqual([]);
      expect(checkFormat(entry.translation)).toEqual([]);
      expect(entry.translation).not.toBe(entry.body);
    }
  });

  it("are shuffled as a permutation with ids that cannot collide with post ids", () => {
    const shuffled = shuffledSamples(() => 0);
    expect(shuffled.map((item) => item.body).sort()).toEqual(SAMPLE_POSTS.map((entry) => entry.body).sort());
    expect(shuffled.every((item) => item.id.startsWith("sample-"))).toBe(true);
    expect(shuffled.map((item) => item.body)).not.toEqual(SAMPLE_POSTS.map((entry) => entry.body));
  });
});
