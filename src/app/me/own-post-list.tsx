"use client";

import { useState } from "react";
import type { MESSAGES } from "@/shared/i18n/messages";
import { ownPostsResponseSchema, type Language, type OwnPostsResponse } from "@/shared/posts/api";
import { PostCard } from "../_components/post-card";

type Messages = (typeof MESSAGES)["ja"];

export function OwnPostList({
  locale,
  initial,
  messages,
}: {
  locale: Language;
  initial: OwnPostsResponse;
  messages: Messages;
}) {
  const [items, setItems] = useState(initial.items);
  const [cursor, setCursor] = useState(initial.nextCursor);
  const [error, setError] = useState<string | null>(null);
  const dateFormat = new Intl.DateTimeFormat(locale === "ja" ? "ja-JP" : "en-US", { dateStyle: "medium", timeStyle: "short" });

  async function remove(id: string) {
    if (!window.confirm(messages.mineDeleteConfirm)) return;
    setError(null);
    try {
      const response = await fetch(`/api/posts/${id}`, { method: "DELETE", credentials: "same-origin" });
      if (response.status !== 204 && response.status !== 404) throw new Error("delete");
      setItems((current) => current.filter((item) => item.id !== id));
    } catch {
      setError(messages.mineDeleteFailed);
    }
  }

  async function more() {
    if (!cursor) return;
    const response = await fetch(`/api/posts/mine?cursor=${encodeURIComponent(cursor)}`, { credentials: "same-origin" });
    const parsed = ownPostsResponseSchema.safeParse(await response.json());
    if (!response.ok || !parsed.success) return;
    setItems((current) => [...current, ...parsed.data.items]);
    setCursor(parsed.data.nextCursor);
  }

  if (!items.length) return <p className="mt-10 text-center text-sm text-stone-600">{messages.mineEmpty}</p>;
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
                <time dateTime={post.createdAt}>{dateFormat.format(new Date(post.createdAt))}</time>
                {" · "}
                {messages[`status_${post.status}`]}
              </span>
              <button type="button" onClick={() => remove(post.id)} className="rounded-full border border-stone-300 px-3 py-1 text-stone-700">
                {messages.mineDelete}
              </button>
            </div>
          </li>
        ))}
      </ul>
      {cursor ? (
        <button type="button" onClick={more} className="self-center rounded-full border border-stone-300 px-5 py-2 text-sm">
          {messages.mineMore}
        </button>
      ) : null}
    </div>
  );
}
