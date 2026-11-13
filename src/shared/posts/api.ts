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

/** The latest review decision shown to the owner (TD v0.5 §1 3): criteria and explanation. */
export const ownReviewSchema = z.strictObject({
  source: z.enum(["ai", "admin"]),
  decision: z.string(),
  ruleIds: z.array(z.string()),
  /** AC07: certain or presumed, for rejections. */
  certainty: z.enum(["certain", "presumed"]).nullable(),
  message: z.string().nullable(),
  /** Rule version the decision was made under; its rule ids are labelled from that version. */
  policyVersion: z.number().int(),
});

const ownPostBase = {
  id: z.uuid(),
  body: z.string(),
  language: z.enum(LANGUAGES),
  backgroundId: z.string(),
  status: z.enum(POST_STATUSES),
  createdAt: z.string(),
  /** A review attempt holds the lease right now; retry would do nothing. */
  reviewInProgress: z.boolean(),
};
export type OwnPostBase = z.infer<z.ZodObject<typeof ownPostBase>>;

/** Owner view: the owner's own post with its time, status and latest review (AC07, AC09). */
export const ownPostSchema = z.strictObject({ ...ownPostBase, review: ownReviewSchema.nullable() });
export type OwnPost = z.infer<typeof ownPostSchema>;

/** Body of POST /api/posts/[id]/revise. */
export const revisePostRequestSchema = z.strictObject({ body: z.string().max(4000) });

/** Error body when deterministic format checks fail: the rules found, the text is kept. */
export const formatErrorSchema = z.strictObject({ error: z.literal("validation_failed"), rules: z.array(z.string()) });
export const ownPostsResponseSchema = z.strictObject({
  items: z.array(ownPostSchema),
  nextCursor: z.string().nullable(),
});
export type OwnPostsResponse = z.infer<typeof ownPostsResponseSchema>;

export const createPostResponseSchema = z.strictObject({ post: ownPostSchema });
