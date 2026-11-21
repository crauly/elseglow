import { z } from "zod";
import samples from "../../../content/samples/everyday-lights.json";
import { LANGUAGES, type FeedItem, type Language } from "./api";
import { isBackgroundId } from "./backgrounds";

/**
 * Sample posts for 日々の灯り: static display data, not posts. They stay in the random feed next to
 * published posts (user decision 2026-11-20, replacing 2026-11-18 "only while no post is published"),
 * are labelled as samples, carry no thank-you or report, and are never stored in the database.
 * `translation` is the text in the other language, so the ja/en switch can be seen with them.
 * `requestKey` is also the key used by the operator seed (db/seed-demo.ts).
 *
 * `content/samples/everyday-lights.json` is the only source. More samples are appended there and are
 * checked by this schema when the module loads: unique `requestKey`, a known language and background,
 * and text that is written in the language it declares.
 */
const JAPANESE = /[\u3040-\u30ff\u3400-\u9fff]/;
const writtenIn = (language: Language, text: string) => (language === "ja" ? JAPANESE.test(text) : /[A-Za-z]/.test(text) && !JAPANESE.test(text));
export const samplePostsSchema = z
  .array(
    z
      .strictObject({
        requestKey: z.uuid(),
        language: z.enum(LANGUAGES),
        backgroundId: z.string().refine(isBackgroundId, "unknown background"),
        body: z.string().min(1),
        translation: z.string().min(1),
      })
      .refine((item) => writtenIn(item.language, item.body), "body is not written in its language")
      .refine((item) => writtenIn(item.language === "ja" ? "en" : "ja", item.translation), "translation is not in the other language"),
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
function shuffle<T>(items: T[], random: () => number): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    const a = result[i];
    const b = result[j];
    if (a !== undefined && b !== undefined) {
      result[i] = b;
      result[j] = a;
    }
  }
  return result;
}
/** The samples in a random order, as the feed shows posts by chance (AC02). */
export function shuffledSamples(random: () => number): SampleFeedItem[] {
  return shuffle(
    SAMPLE_POSTS.map((entry) => ({
      id: `sample-${entry.requestKey}`,
      body: entry.body,
      language: entry.language,
      backgroundId: entry.backgroundId,
      sampleTranslation: entry.translation,
    })),
    random,
  );
}
/** One random batch of published posts and samples together, in a single random order. */
export function mixedFeed(posts: FeedItem[], random: () => number): (FeedItem | SampleFeedItem)[] {
  return shuffle<FeedItem | SampleFeedItem>([...posts, ...shuffledSamples(random)], random);
}
