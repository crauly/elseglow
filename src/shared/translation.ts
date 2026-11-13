import { z } from "zod";
import { LANGUAGES } from "@/shared/posts/api";

/**
 * A published post as shown to one reader: the original, or a translation of it, never both as
 * separate posts. `fallback` means a translation was wanted but failed, so the original is shown
 * with its language. No id, author, time or review data.
 */
export const displayedPostSchema = z.strictObject({
  body: z.string(),
  language: z.enum(LANGUAGES),
  originalLanguage: z.enum(LANGUAGES),
  translated: z.boolean(),
  fallback: z.literal(true).optional(),
});
export type DisplayedPost = z.infer<typeof displayedPostSchema>;

/** Other query parameters (for example a cache buster) are ignored. */
export const translationQuerySchema = z.object({ to: z.enum(LANGUAGES) });
