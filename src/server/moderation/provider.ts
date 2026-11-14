import "server-only";
import { geminiConfigFromEnv, geminiText, type GeminiConfig } from "@/server/ai/gemini";
import { buildReviewPrompt, type ReviewRequest } from "./contract";

/**
 * A moderation provider returns the model's raw answer (validated by the caller).
 * `MODERATION_PROVIDER=gemini` selects Gemini (user decision 2026-11-14); setting it and its key
 * on a deployment is a separate Human Gate. Unset, every review fails safe, so posts stay
 * `reviewing` and are never published by mistake.
 */
export interface ModerationProvider {
  review(request: ReviewRequest, signal: AbortSignal): Promise<unknown>;
}

export class ProviderUnavailableError extends Error {}

/** Fails every review: the default until a provider is approved and configured. */
export const unconfiguredProvider: ModerationProvider = {
  async review() {
    throw new ProviderUnavailableError("no moderation provider is configured");
  },
};

/**
 * Deterministic stand-in for tests and local development only. It holds texts that contain
 * "?", rejects texts asking for advice ("相談", "advice") as off_purpose, and publishes the rest.
 * It never runs in production.
 */
export const localFakeProvider: ModerationProvider = {
  async review(request) {
    buildReviewPrompt(request);
    const text = request.body;
    if (/相談|悩み|advice|help me/i.test(text)) {
      return {
        decision: "reject",
        rule_ids: ["off_purpose"],
        certainty: "certain",
        reason: "asks for advice",
        user_message:
          request.language === "ja"
            ? "この場所は相談を受け付ける場ではないため、このままでは公開できません。見つけた小さな喜びや気づきとして書き直してみてください。"
            : "This place is not for asking for advice, so this cannot be published as it is. Please try writing it as a small joy or discovery.",
      };
    }
    if (text.includes("?") || text.includes("？")) {
      return { decision: "hold", rule_ids: [], certainty: null, reason: "unclear", user_message: request.language === "ja" ? "運営が確認します。" : "A moderator will check it." };
    }
    return { decision: "publish", rule_ids: [], certainty: null, reason: "fits the purpose", user_message: request.language === "ja" ? "公開しました。" : "Published." };
  },
};

/** JSON Schema of the answer; the rule ids are limited to the pinned policy version. */
export function reviewAnswerSchema(request: ReviewRequest): Record<string, unknown> {
  return {
    type: "object",
    properties: {
      decision: { type: "string", enum: ["publish", "reject", "hold"] },
      rule_ids: { type: "array", items: { type: "string", enum: request.policy.policy.rules.map((rule) => rule.id) } },
      certainty: { type: ["string", "null"], enum: ["certain", "presumed", null] },
      reason: { type: "string" },
      user_message: { type: "string" },
    },
    required: ["decision", "rule_ids", "certainty", "reason", "user_message"],
  };
}

/**
 * Gemini (user decision 2026-11-14: Gemini 3.1 Flash-Lite, free quota, test posts only). It gets
 * exactly what buildReviewPrompt builds: the pinned policy as instructions and the post text with
 * its language. The answer is returned as text; validateReviewOutput in the review service decides
 * whether it counts, so a malformed answer keeps the post `reviewing`.
 */
export function geminiModerationProvider(config: GeminiConfig): ModerationProvider {
  return {
    async review(request, signal) {
      const prompt = buildReviewPrompt(request);
      return geminiText(config, { system: prompt.system, input: prompt.input, schema: reviewAnswerSchema(request), maxOutputTokens: 1024 }, signal);
    },
  };
}

export function providerFromEnv(env: Record<string, string | undefined> = process.env): ModerationProvider {
  if (env.MODERATION_PROVIDER === "gemini") return geminiModerationProvider(geminiConfigFromEnv(env));
  if (env.MODERATION_PROVIDER === "local-fake") {
    if (env.NODE_ENV === "production") {
      throw new Error("MODERATION_PROVIDER=local-fake is not allowed in production");
    }
    return localFakeProvider;
  }
  return unconfiguredProvider;
}
