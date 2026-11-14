import "server-only";
import type { Sql } from "postgres";
import { appError, type AppError } from "@/server/errors";
import { cachedTranslation, publishedOriginal, storeTranslation } from "@/server/repositories/translations";
import { defaultTranslationGuard, type TranslationGuard } from "@/server/translation/guard";
import {
  translationOutputSchema,
  translationProviderFromEnv,
  unconfiguredTranslationProvider,
  type TranslationProvider,
} from "@/server/translation/provider";
import type { Language } from "@/shared/posts/api";
import type { DisplayedPost } from "@/shared/translation";
import { err, ok, type Result } from "@/shared/result";

/** Shorter than a page's patience; a slow engine never blocks the original from being read. */
/** Same as the review timeout: live Gemini answers mostly take about 1 s, with occasional spikes over 5 s. */
export const TRANSLATION_TIMEOUT_MS = 8_000;

export type TranslationOptions = {
  provider?: TranslationProvider;
  timeoutMs?: number;
  /** Defaults to the shared guard for the configured engine, and to none for an injected provider. */
  guard?: TranslationGuard | null;
};

async function callProvider(provider: TranslationProvider, text: string, from: Language, to: Language, timeoutMs: number): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const raw = await Promise.race([
      provider.translate({ text, from, to }, controller.signal),
      new Promise<never>((_resolve, reject) => {
        controller.signal.addEventListener("abort", () => reject(new Error("translation timeout")), { once: true });
      }),
    ]);
    const parsed = translationOutputSchema.safeParse(raw);
    return parsed.success ? parsed.data.text : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * A published post in the reader's language (START HERE v2.0): the original when it is already
 * in that language; otherwise a stored translation for this original version, target and engine,
 * or a new one. Any failure shows the original with its language. Not published: not found.
 * No transaction is held across the provider call.
 */
export async function displayedPost(
  sql: Sql,
  postId: string,
  target: Language,
  options: TranslationOptions = {},
): Promise<Result<DisplayedPost, AppError>> {
  const original = await publishedOriginal(sql, postId);
  if (!original) return err(appError("not_found"));
  const originalView: DisplayedPost = { body: original.body, language: original.language, originalLanguage: original.language, translated: false };
  if (original.language === target) return ok(originalView);

  // A misconfigured engine (e.g. no key) is a failure like any other: the reader gets the original.
  let provider: TranslationProvider;
  try {
    provider = options.provider ?? translationProviderFromEnv();
  } catch {
    return ok({ ...originalView, fallback: true });
  }
  // No engine configured: nothing can be cached or produced, so show the original at once.
  if (provider === unconfiguredTranslationProvider) return ok({ ...originalView, fallback: true });
  const key = { postId, revision: original.revision, target, engine: provider.engine };
  const cached = await cachedTranslation(sql, key);
  if (cached !== undefined) return ok({ body: cached, language: target, originalLanguage: original.language, translated: true });

  // The configured engine is guarded (rate and failure cache); an injected provider only if asked.
  const guard = options.guard !== undefined ? options.guard : options.provider ? null : defaultTranslationGuard;
  const guardKey = `${postId}:${original.revision}:${target}:${provider.engine}`;
  if (guard && !guard.allow(guardKey)) return ok({ ...originalView, fallback: true });
  const text = await callProvider(provider, original.body, original.language, target, options.timeoutMs ?? TRANSLATION_TIMEOUT_MS);
  if (text === null) {
    guard?.failed(guardKey);
    return ok({ ...originalView, fallback: true });
  }
  await storeTranslation(sql, key, text);
  return ok({ body: text, language: target, originalLanguage: original.language, translated: true });
}
