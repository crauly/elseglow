"use client";

import { useEffect, useRef, useState } from "react";
import type { MESSAGES } from "@/shared/i18n/messages";
import { feedResponseSchema, type FeedItem, type Language } from "@/shared/posts/api";
import { mixedFeed, type SampleFeedItem } from "@/shared/posts/samples";
import { SHIORI_FADE_OUT_MS } from "@/shared/shiori/fade";
import { displayedPostSchema, type DisplayedPost } from "@/shared/translation";
import { PostActions } from "./post-actions";
import { PostCard } from "./post-card";

type Messages = (typeof MESSAGES)["ja"];

const fill = (text: string, lang: string) => text.replace("{lang}", lang);

type ViewItem = FeedItem | SampleFeedItem;
const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const isSample = (item: ViewItem): item is SampleFeedItem => "sampleTranslation" in item;

/**
 * The post in the reader's language (START HERE v2.0): the original when it is already in that
 * language, otherwise its translation, labelled as such, with the original one tap away. When no
 * translation is available the original is shown and its language is named.
 */
function ReadablePost({ item, locale, messages }: { item: ViewItem; locale: Language; messages: Messages }) {
  const needsTranslation = item.language !== locale;
  const [fetched, setFetched] = useState<DisplayedPost | null>(null);
  const [showOriginal, setShowOriginal] = useState(false);

  useEffect(() => {
    if (!needsTranslation || isSample(item)) return;
    let cancelled = false;
    fetch(`/api/posts/${item.id}/translation?to=${locale}`, { cache: "no-store" })
      .then(async (response) => {
        const parsed = displayedPostSchema.safeParse(await response.json());
        if (!cancelled) setFetched(response.ok && parsed.success ? parsed.data : { body: item.body, language: item.language, originalLanguage: item.language, translated: false, fallback: true });
      })
      .catch(() => {
        if (!cancelled) setFetched({ body: item.body, language: item.language, originalLanguage: item.language, translated: false, fallback: true });
      });
    return () => {
      cancelled = true;
    };
  }, [item, locale, needsTranslation]);

  // A sample carries its other-language text, derived from the current locale so a language switch
  // (router.refresh keeps this state) updates it; only real posts ask the translation API.
  const shown: DisplayedPost | null = isSample(item)
    ? needsTranslation
      ? { body: item.sampleTranslation, language: locale, originalLanguage: item.language, translated: true }
      : null
    : fetched;
  const originalName = messages[`languageName_${item.language}`];
  const translation = needsTranslation && shown?.translated && !showOriginal ? shown : null;
  return (
    <div className="flex w-full flex-col items-center gap-2">
      <PostCard backgroundId={item.backgroundId} lang={translation ? translation.language : item.language}>
        {translation ? translation.body : item.body}
      </PostCard>
      {needsTranslation && shown ? (
        <p className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-center text-xs text-stone-600">
          {shown.translated ? (
            <>
              <span>{showOriginal ? fill(messages.originalIn, originalName) : fill(messages.translatedFrom, originalName)}</span>
              <button type="button" onClick={() => setShowOriginal((value) => !value)} className="rounded-full border border-stone-300 px-3 py-1 text-stone-700">
                {showOriginal ? messages.showTranslation : messages.showOriginal}
              </button>
            </>
          ) : (
            <span>{fill(messages.translationUnavailable, originalName)}</span>
          )}
        </p>
      ) : null}
    </div>
  );
}

/**
 * One post at a time; "next" moves through the batch and fetches a new random batch at the end.
 * A signed-in reader may also send a thank-you or a report. Like 言の葉のしおり, each post fades in,
 * and "next" fades it out first (same animations and timing); with reduced motion it switches at once.
 */
export function FeedViewer({
  initial,
  locale,
  messages,
  signedIn,
}: {
  /** One random batch of published posts and static samples (mixedFeed, built on the server). */
  initial: (FeedItem | SampleFeedItem)[];
  locale: Language;
  messages: Messages;
  signedIn: boolean;
}) {
  const [items, setItems] = useState<ViewItem[]>(initial);
  const [index, setIndex] = useState(0);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const fadeTimer = useRef<number | null>(null);
  const current = items[index];

  useEffect(() => () => {
    if (fadeTimer.current !== null) window.clearTimeout(fadeTimer.current);
  }, []);

  function next() {
    if (leaving || loading) return;
    if (reducedMotion()) {
      void advance();
      return;
    }
    setLeaving(true);
    fadeTimer.current = window.setTimeout(() => {
      fadeTimer.current = null;
      // The next post mounts and fades in; when the same post stays (fetch failed), it fades back in.
      void advance().finally(() => setLeaving(false));
    }, SHIORI_FADE_OUT_MS);
  }

  async function advance() {
    if (index + 1 < items.length) {
      setIndex(index + 1);
      return;
    }
    setLoading(true);
    setFailed(false);
    try {
      const response = await fetch("/api/feed", { cache: "no-store" });
      const parsed = feedResponseSchema.safeParse(await response.json());
      if (!response.ok || !parsed.success) throw new Error("feed");
      // Avoid showing the same post twice in a row when the new batch starts with it.
      // Samples are mixed into every new batch, so they keep appearing next to published posts.
      const batch = mixedFeed(parsed.data.items, Math.random);
      const fresh = batch.filter((item, position) => position > 0 || item.id !== current?.id);
      setItems(fresh.length ? fresh : batch);
      setIndex(0);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }

  if (!current) {
    return <p className="mt-10 text-center text-sm text-stone-600">{messages.feedEmpty}</p>;
  }
  return (
    <section className="flex flex-col items-center gap-5" aria-live="polite">
      <div
        key={`post-${current.id}`}
        data-testid="feed-stage"
        data-leaving={leaving}
        aria-busy={leaving}
        className={`flex w-full flex-col items-center gap-5 motion-reduce:animate-none ${leaving ? "animate-shiori-fade-out" : "animate-shiori-fade-in"}`}
      >
        <ReadablePost item={current} locale={locale} messages={messages} />
        {isSample(current) ? <p className="text-center text-xs text-stone-600">{messages.feedSampleNote}</p> : null}
        {signedIn && !isSample(current) ? <PostActions postId={current.id} messages={messages} /> : null}
      </div>
      {failed ? (
        <p role="alert" className="text-center text-sm text-rose-700">
          {messages.feedError}
        </p>
      ) : null}
      <button
        type="button"
        onClick={next}
        disabled={loading || leaving}
        className="rounded-full bg-emerald-700 px-6 py-3 text-sm font-medium text-white disabled:opacity-60"
      >
        {messages.feedNext}
      </button>
    </section>
  );
}
