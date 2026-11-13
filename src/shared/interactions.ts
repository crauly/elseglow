import { z } from "zod";

/** Fixed thank-you phrases (AC10): no free text. `reached` is the wordless "届いたよ". */
export const REACTION_CODES = ["thanks", "memorable", "warm", "reached"] as const;
export type ReactionCode = (typeof REACTION_CODES)[number];

/** Fixed report reasons (AC11). */
export const REPORT_REASONS = ["inappropriate", "personal_info", "advertising", "off_purpose", "other"] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export const thanksRequestSchema = z.strictObject({ reaction: z.enum(REACTION_CODES) });
export const reportRequestSchema = z.strictObject({ reason: z.enum(REPORT_REASONS) });

/** Owner inbox: which phrases reached each of the owner's posts, without senders or counts. */
export const inboxItemSchema = z.strictObject({
  postId: z.uuid(),
  body: z.string(),
  reactions: z.array(z.enum(REACTION_CODES)),
});
export const inboxResponseSchema = z.strictObject({ items: z.array(inboxItemSchema) });
export type InboxItem = z.infer<typeof inboxItemSchema>;

/** Setting bounds: 333 points = 999 code points at most, inside the 1000-code-point body bound. */
export const POINT_LIMIT_RANGE = { min: 1, max: 333 } as const;
export const APPRECIATION_LIMIT_RANGE = { min: 1, max: 10 } as const;

export const settingsSchema = z.strictObject({
  postPointLimit: z.number().int().min(POINT_LIMIT_RANGE.min).max(POINT_LIMIT_RANGE.max),
  appreciationLimitPerPost: z.number().int().min(APPRECIATION_LIMIT_RANGE.min).max(APPRECIATION_LIMIT_RANGE.max),
});
export type Settings = z.infer<typeof settingsSchema>;

export const adminDecisionRequestSchema = z.discriminatedUnion("decision", [
  // `revision`: the revision the moderator read; a newer one makes the decision stale (409).
  z.strictObject({ decision: z.literal("publish"), revision: z.number().int().min(1), message: z.string().trim().max(500).optional() }),
  z.strictObject({
    decision: z.literal("reject"),
    revision: z.number().int().min(1),
    ruleIds: z.array(z.string()).min(1).max(10),
    message: z.string().trim().max(500).optional(),
  }),
  z.strictObject({
    decision: z.literal("unpublish"),
    ruleIds: z.array(z.string()).max(10),
    message: z.string().trim().max(500).optional(),
  }),
]);
export type AdminDecisionRequest = z.infer<typeof adminDecisionRequestSchema>;

export const reportResolutionRequestSchema = z.strictObject({ resolution: z.enum(["kept", "unpublished"]) });

/** Admin queue: held posts (AI holds and appeals) and open reports, with text and history. */
export const adminReviewSchema = z.strictObject({
  source: z.enum(["ai", "appeal", "admin"]),
  decision: z.string(),
  ruleIds: z.array(z.string()),
  reason: z.string().nullable(),
  message: z.string().nullable(),
  revision: z.number(),
  /** Rule version the decision used: its rule ids are labelled from that version. */
  policyVersion: z.number().int(),
  createdAt: z.string(),
});
export const adminQueueSchema = z.strictObject({
  held: z.array(
    z.strictObject({
      postId: z.uuid(),
      body: z.string(),
      language: z.enum(["ja", "en"]),
      /** The revision shown; the decision request sends it back. */
      revision: z.number().int(),
      /** Rule version pinned to the post: a rejection may cite only its rules. */
      policyVersion: z.number().int(),
      appealed: z.boolean(),
      history: z.array(adminReviewSchema),
    }),
  ),
  reports: z.array(
    z.strictObject({
      reportId: z.uuid(),
      postId: z.uuid(),
      body: z.string(),
      postStatus: z.string(),
      reason: z.enum(REPORT_REASONS),
      createdAt: z.string(),
      history: z.array(adminReviewSchema),
    }),
  ),
});
export type AdminQueue = z.infer<typeof adminQueueSchema>;
