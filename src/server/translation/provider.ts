import "server-only";
import { z } from "zod";
import type { Language } from "@/shared/posts/api";

/**
 * A translation provider renders one published original into the other UI language. It gets the
 * text and the two languages only, never an id, author or any other post. No production engine
 * is connected: choosing one, its cost limit and per-client limits is a Human Gate (project.md).
 * Until then `TRANSLATION_PROVIDER` is unset and every reader sees the original with its language.
 */
export type TranslationRequest = { text: string; from: Language; to: Language };

export interface TranslationProvider {
  /** Part of the cache key: a new engine or engine version gets its own translations. */
  readonly engine: string;
  translate(request: TranslationRequest, signal: AbortSignal): Promise<unknown>;
}

/** What a provider must return; anything else is a failure and the original is shown. */
export const translationOutputSchema = z.strictObject({ text: z.string().trim().min(1).max(4000) });

export class TranslationUnavailableError extends Error {}

/** Translates nothing: the default until an engine is approved and configured. */
export const unconfiguredTranslationProvider: TranslationProvider = {
  engine: "none",
  async translate() {
    throw new TranslationUnavailableError("no translation provider is configured");
  },
};

/**
 * Deterministic stand-in for tests and local development only: it marks the text with the target
 * language instead of translating it, so a screen can never pass it off as a real translation.
 */
export const localFakeTranslationProvider: TranslationProvider = {
  engine: "local-fake-1",
  async translate(request) {
    return { text: `[${request.to}] ${request.text}` };
  },
};

export function translationProviderFromEnv(env: Record<string, string | undefined> = process.env): TranslationProvider {
  if (env.TRANSLATION_PROVIDER === "local-fake") {
    if (env.NODE_ENV === "production") {
      throw new Error("TRANSLATION_PROVIDER=local-fake is not allowed in production");
    }
    return localFakeTranslationProvider;
  }
  return unconfiguredTranslationProvider;
}
