"use client";

import { useState } from "react";
import { feedResponseSchema, type FeedItem } from "@/shared/posts/api";
import { PostCard } from "./post-card";

type Labels = { next: string; empty: string; error: string };

/** One post at a time; "next" moves through the batch and fetches a new random batch at the end. */
export function FeedViewer({ initial, labels }: { initial: FeedItem[]; labels: Labels }) {
  const [items, setItems] = useState(initial);
  const [index, setIndex] = useState(0);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const current = items[index];

  async function next() {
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
      const fresh = parsed.data.items.filter((item, position) => position > 0 || item.id !== current?.id);
      setItems(fresh.length ? fresh : parsed.data.items);
      setIndex(0);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }

  if (!current) {
    return <p className="mt-10 text-center text-sm text-stone-600">{labels.empty}</p>;
  }
  return (
    <section className="flex flex-col items-center gap-5" aria-live="polite">
      <PostCard backgroundId={current.backgroundId} lang={current.language}>
        {current.body}
      </PostCard>
      {failed ? (
        <p role="alert" className="text-center text-sm text-rose-700">
          {labels.error}
        </p>
      ) : null}
      <button
        type="button"
        onClick={next}
        disabled={loading}
        className="rounded-full bg-emerald-700 px-6 py-3 text-sm font-medium text-white disabled:opacity-60"
      >
        {labels.next}
      </button>
    </section>
  );
}
