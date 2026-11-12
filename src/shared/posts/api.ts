import { z } from "zod";
import { isBackgroundId } from "./backgrounds";

/** UI and post languages of the hackathon version (START HERE v2.0: ja and en only). */
export const LANGUAGES = ["ja", "en"] as const;
export type Language = (typeof LANGUAGES)[number];

export const createPostRequestSchema = z.strictObject({
  body: z.string().max(4000),
  language: z.enum(LANGUAGES),
  /** Optional: when absent the server picks one of the 6 backgrounds. */
  backgroundId: z.string().refine(isBackgroundId, "unknown background").optional(),
  /** One per composed post; reused on retry so a retry never creates a second post (AC08). */
  requestKey: z.uuid(),
});
export type CreatePostRequest = z.infer<typeof createPostRequestSchema>;

/** Public feed item: no author, no time, no counts, no review data (AC01). */
export const feedItemSchema = z.strictObject({
  id: z.uuid(),
  body: z.string(),
  language: z.enum(LANGUAGES),
  backgroundId: z.string(),
});
export type FeedItem = z.infer<typeof feedItemSchema>;
export const feedResponseSchema = z.strictObject({ items: z.array(feedItemSchema) });

export const POST_STATUSES = ["reviewing", "published", "rejected", "held", "unpublished", "deleted"] as const;
export type PostStatus = (typeof POST_STATUSES)[number];

/** Owner view: the owner's own post with its time and status (AC09). */
export const ownPostSchema = z.strictObject({
  id: z.uuid(),
  body: z.string(),
  language: z.enum(LANGUAGES),
  backgroundId: z.string(),
  status: z.enum(POST_STATUSES),
  createdAt: z.string(),
});
export type OwnPost = z.infer<typeof ownPostSchema>;
export const ownPostsResponseSchema = z.strictObject({
  items: z.array(ownPostSchema),
  nextCursor: z.string().nullable(),
});
export type OwnPostsResponse = z.infer<typeof ownPostsResponseSchema>;

export const createPostResponseSchema = z.strictObject({ post: ownPostSchema });
