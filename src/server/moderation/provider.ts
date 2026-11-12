import "server-only";
import { buildReviewPrompt, type ReviewRequest } from "./contract";

/**
 * A moderation provider returns the model's raw answer (validated by the caller).
 * No production provider is connected: choosing a model, an API key and a cost limit is a Human
 * Gate (project.md). Until then `MODERATION_PROVIDER` is unset and every review fails safe, so
 * posts stay `reviewing` and are never published by mistake.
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

export function providerFromEnv(env: Record<string, string | undefined> = process.env): ModerationProvider {
  if (env.MODERATION_PROVIDER === "local-fake") {
    if (env.NODE_ENV === "production") {
      throw new Error("MODERATION_PROVIDER=local-fake is not allowed in production");
    }
    return localFakeProvider;
  }
  return unconfiguredProvider;
}
