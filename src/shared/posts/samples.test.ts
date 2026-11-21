import { describe, expect, it } from "vitest";
import { checkFormat } from "@/shared/moderation/format";
import { BACKGROUND_IDS } from "./backgrounds";
import type { FeedItem } from "./api";
import { mixedFeed, SAMPLE_POSTS, samplePostsSchema, shuffledSamples } from "./samples";

// The 8 original samples. Samples are only ever appended to the JSON file, so these must stay.
const ORIGINAL_KEYS = [
  "136b2a3f-25be-4f34-8d75-7e08385f3fb4",
  "ec1d571f-0203-4f14-a024-b72666c2aa35",
  "5d3e93ae-12e4-4a87-b7e0-49ae4227ad2e",
  "2c0cffd2-ae48-4bbc-9a6f-69ea1b234a62",
  "806d45e3-e8e9-4816-9e28-3f27b40165cb",
  "0febc7fd-f4de-47d7-ac22-423bb22eb54c",
  "b8d1cab7-93ce-422e-b99f-d51293431213",
  "b1872d83-fff4-4c09-98e1-6c17810f9d43",
];
const valid = { requestKey: "11111111-1111-4111-8111-111111111111", language: "ja", backgroundId: "bg-morning", body: "朝の空気がおいしかった。", translation: "The morning air tasted good." };

describe("sample posts for 日々の灯り", () => {
  it("keep the original samples, in ja and en over all 6 backgrounds, each with a translation, within the format rules", () => {
    expect(SAMPLE_POSTS.length).toBeGreaterThanOrEqual(8);
    const keys = SAMPLE_POSTS.map((entry) => entry.requestKey);
    for (const key of ORIGINAL_KEYS) expect(keys).toContain(key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(new Set(SAMPLE_POSTS.map((entry) => entry.language))).toEqual(new Set(["ja", "en"]));
    expect(new Set(SAMPLE_POSTS.map((entry) => entry.backgroundId))).toEqual(new Set(BACKGROUND_IDS));
    for (const entry of SAMPLE_POSTS) {
      expect(checkFormat(entry.body)).toEqual([]);
      expect(checkFormat(entry.translation)).toEqual([]);
      expect(entry.translation).not.toBe(entry.body);
    }
  });

  it("rejects appended data that repeats a key, names an unknown background or language, or is in the wrong language", () => {
    expect(samplePostsSchema.safeParse([valid]).success).toBe(true);
    expect(samplePostsSchema.safeParse([valid, { ...valid, body: "別の本文です。" }]).success).toBe(false);
    expect(samplePostsSchema.safeParse([{ ...valid, backgroundId: "bg-unknown" }]).success).toBe(false);
    expect(samplePostsSchema.safeParse([{ ...valid, language: "fr" }]).success).toBe(false);
    expect(samplePostsSchema.safeParse([{ ...valid, body: "A morning sentence." }]).success).toBe(false);
    expect(samplePostsSchema.safeParse([{ ...valid, translation: "朝の空気。" }]).success).toBe(false);
    expect(samplePostsSchema.safeParse([{ ...valid, extra: 1 }]).success).toBe(false);
  });

  it("are shuffled as a permutation with ids that cannot collide with post ids", () => {
    const shuffled = shuffledSamples(() => 0);
    expect(shuffled.map((item) => item.body).sort()).toEqual(SAMPLE_POSTS.map((entry) => entry.body).sort());
    expect(shuffled.every((item) => item.id.startsWith("sample-"))).toBe(true);
    expect(shuffled.map((item) => item.body)).not.toEqual(SAMPLE_POSTS.map((entry) => entry.body));
  });

  it("stay in the feed next to published posts", () => {
    const post: FeedItem = { id: "post-1", body: "公開済みの投稿", language: "ja", backgroundId: "bg-morning" };
    const batch = mixedFeed([post], () => 0.5);
    expect(batch).toHaveLength(SAMPLE_POSTS.length + 1);
    expect(batch.filter((item) => item.id === "post-1")).toHaveLength(1);
    expect(batch.filter((item) => item.id.startsWith("sample-"))).toHaveLength(SAMPLE_POSTS.length);
    expect(mixedFeed([], () => 0.5)).toHaveLength(SAMPLE_POSTS.length);
  });
});
