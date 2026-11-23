"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import type { MESSAGES } from "@/shared/i18n/messages";
import { ownPostsResponseSchema, type Language, type OwnPost, type OwnPostsResponse } from "@/shared/posts/api";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PostCard } from "../_components/post-card";
import { ReviewOutcome, type RuleLabels } from "../_components/review-outcome";

type Messages = (typeof MESSAGES)["ja"];

const subscribeNothing = () => () => {};

/**
 * The time is formatted in the reader's time zone only after hydration; the server render shows
 * no clock text, so server and browser output never differ.
 */
function useHydrated(): boolean {
  return useSyncExternalStore(subscribeNothing, () => true, () => false);
}

function mergeById(current: OwnPost[], incoming: OwnPost[]): OwnPost[] {
  const known = new Set(current.map((item) => item.id));
  return [...current, ...incoming.filter((item) => !known.has(item.id))];
}

export function OwnPostList({
  locale,
  initial,
  messages,
  ruleLabels,
}: {
  locale: Language;
  initial: OwnPostsResponse;
  messages: Messages;
  ruleLabels: RuleLabels;
}) {
  const [items, setItems] = useState(initial.items);
  const [cursor, setCursor] = useState(initial.nextCursor);
  const [loadingMore, setLoadingMore] = useState(false);
  const inFlight = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const hydrated = useHydrated();
  const router = useRouter();
  const dateFormat = new Intl.DateTimeFormat(locale === "ja" ? "ja-JP" : "en-US", { dateStyle: "medium", timeStyle: "short" });

  async function remove(id: string) {
    if (!window.confirm(messages.mineDeleteConfirm)) return;
    setError(null);
    try {
      const response = await fetch(`/api/posts/${id}`, { method: "DELETE", credentials: "same-origin" });
      if (response.status !== 204 && response.status !== 404) throw new Error("delete");
      setItems((current) => current.filter((item) => item.id !== id));
      // The inbox above is server-rendered: reload it so the deleted text disappears there too.
      router.refresh();
    } catch {
      setError(messages.mineDeleteFailed);
    }
  }

  async function more() {
    // One page request at a time; a second click while loading does nothing.
    if (!cursor || inFlight.current) return;
    inFlight.current = true;
    setLoadingMore(true);
    try {
      const response = await fetch(`/api/posts/mine?cursor=${encodeURIComponent(cursor)}`, { credentials: "same-origin" });
      const parsed = ownPostsResponseSchema.safeParse(await response.json());
      if (!response.ok || !parsed.success) throw new Error("page");
      setItems((current) => mergeById(current, parsed.data.items));
      setCursor(parsed.data.nextCursor);
    } catch {
      setError(messages.feedError);
    } finally {
      inFlight.current = false;
      setLoadingMore(false);
    }
  }

  // The empty state is final only when there is no older page left to load.
  if (!items.length && !cursor) {
    return (
      <div className="mt-10 flex flex-col items-center gap-4 text-center text-sm text-stone-600">
        <p>{messages.mineEmpty}</p>
        <Link href="/post" className="rounded-full bg-emerald-700 px-5 py-2 font-medium text-white">
          {messages.mineEmptyAction}
        </Link>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-6">
      {error ? (
        <p role="alert" className="text-sm text-rose-700">
          {error}
        </p>
      ) : null}
      <ul className="flex flex-col gap-6">
        {items.map((post) => (
          <li key={post.id} className="flex flex-col gap-2">
            <PostCard backgroundId={post.backgroundId} lang={post.language}>
              {post.body}
            </PostCard>
            <div className="flex items-center justify-between text-xs text-stone-600">
              <span>
                <time dateTime={post.createdAt}>{hydrated ? dateFormat.format(new Date(post.createdAt)) : ""}</time>
                {" · "}
                {messages[`status_${post.status}`]}
              </span>
              <button type="button" onClick={() => remove(post.id)} className="rounded-full border border-stone-300 px-3 py-1 text-stone-700">
                {messages.mineDelete}
              </button>
            </div>
            {post.status === "rejected" || post.status === "reviewing" ? (
              <div className="flex flex-col items-start gap-2">
                <ReviewOutcome
                  post={post}
                  messages={messages}
                  ruleLabels={ruleLabels}
                  onChange={(next) => setItems((current) => current.map((item) => (item.id === next.id ? next : item)))}
                />
                {post.status === "rejected" ? (
                  <Link href={`/post?revise=${post.id}`} className="rounded-full border border-stone-300 px-4 py-2 text-sm text-stone-700">
                    {messages.mineRevise}
                  </Link>
                ) : null}
              </div>
            ) : null}
          </li>
        ))}
      </ul>
      {cursor ? (
        <button
          type="button"
          onClick={more}
          disabled={loadingMore}
          className="self-center rounded-full border border-stone-300 px-5 py-2 text-sm disabled:opacity-50"
        >
          {messages.mineMore}
        </button>
      ) : null}
    </div>
  );
}
