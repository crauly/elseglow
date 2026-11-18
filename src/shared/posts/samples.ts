import { z } from "zod";
import samples from "../../../content/samples/everyday-lights.json";
import { LANGUAGES, type Language } from "./api";
import { isBackgroundId } from "./backgrounds";

/**
 * Sample posts for 日々の灯り (user decision 2026-11-18): static display data, not posts. They are
 * shown only while no user post is published, are labelled as samples, carry no thank-you or
 * report, and are never stored in the database. `translation` is the text in the other language,
 * so the ja/en switch can be seen with them. `requestKey` is also the key used by the operator
 * seed (db/seed-demo.ts).
 */
const samplePostsSchema = z
  .array(
    z.strictObject({
      requestKey: z.uuid(),
      language: z.enum(LANGUAGES),
      backgroundId: z.string().refine(isBackgroundId, "unknown background"),
      body: z.string().min(1),
      translation: z.string().min(1),
    }),
  )
  .min(1)
  .refine((items) => new Set(items.map((item) => item.requestKey)).size === items.length, "duplicate request key");

export type SamplePostEntry = z.infer<typeof samplePostsSchema>[number];

export const SAMPLE_POSTS: SamplePostEntry[] = samplePostsSchema.parse(samples);

/** What the feed shows for one sample: the same fields as a feed item, plus the other-language text. */
export type SampleFeedItem = {
  id: string;
  body: string;
  language: Language;
  backgroundId: string;
  sampleTranslation: string;
};

/** The samples in a random order, as the feed shows posts by chance (AC02). */
export function shuffledSamples(random: () => number): SampleFeedItem[] {
  const items = SAMPLE_POSTS.map((entry) => ({
    id: `sample-${entry.requestKey}`,
    body: entry.body,
    language: entry.language,
    backgroundId: entry.backgroundId,
    sampleTranslation: entry.translation,
  }));
  for (let i = items.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    const a = items[i];
    const b = items[j];
    if (a && b) {
      items[i] = b;
      items[j] = a;
    }
  }
  return items;
}
