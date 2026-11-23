"use client";

import Link from "next/link";
import { useState } from "react";
import type { MESSAGES } from "@/shared/i18n/messages";
import { ruleLabel, type RuleLabels } from "@/shared/moderation/labels";
import { createPostResponseSchema, type OwnPost } from "@/shared/posts/api";
import { ReviewSourceTag } from "./review-source";

type Messages = (typeof MESSAGES)["ja"];
export type { RuleLabels };

/**
 * The owner's view of a review (TD v0.5 §1 3, §2): published, rejected with the criteria and the
 * explanation (and an appeal), held, or not finished (with a retry). A review that did not finish
 * is never described as a violation.
 */
export function ReviewOutcome({
  post,
  messages,
  ruleLabels,
  onChange,
}: {
  post: OwnPost;
  messages: Messages;
  ruleLabels: RuleLabels;
  onChange: (post: OwnPost) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function act(action: "retry" | "appeal") {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/posts/${post.id}/${action}`, { method: "POST", credentials: "same-origin" });
      const parsed = createPostResponseSchema.safeParse(await response.json().catch(() => null));
      if (!response.ok || !parsed.success) throw new Error(action);
      onChange(parsed.data.post);
    } catch {
      setError(action === "retry" ? messages.postRetryFailed : messages.postErrorNetwork);
    } finally {
      setBusy(false);
    }
  }

  const button = "rounded-full border border-emerald-700 px-4 py-2 text-sm text-emerald-800 disabled:opacity-50";

  switch (post.status) {
    case "published":
      return (
        <p role="status" className="text-sm text-stone-700">
          {messages.postPublished}
        </p>
      );
    case "held":
      return (
        <div role="status" className="flex flex-col gap-1 text-sm text-stone-700">
          <p>{messages.postHeld}</p>
          <p className="text-xs text-stone-600">{messages.postHeldNote}</p>
        </div>
      );
    case "reviewing":
      return (
        <div role="status" className="flex flex-col items-center gap-3 text-sm text-stone-700">
          <p>{post.reviewInProgress ? messages.postReviewing : messages.postUnfinished}</p>
          {/* While another attempt holds the lease, retry changes nothing and returns the current
              state, so the same request doubles as "check the status" and never goes stale. */}
          <button type="button" className={button} disabled={busy} onClick={() => act("retry")}>
            {post.reviewInProgress ? messages.postCheckStatus : messages.postRetry}
          </button>
          {error ? (
            <p role="alert" className="text-rose-700">
              {error}
            </p>
          ) : null}
        </div>
      );
    case "rejected": {
      // A moderator's decision has no certainty and is the answer to an appeal, so it is worded
      // as the moderator's finding and offers rewriting only.
      const byModerator = post.review?.source === "admin";
      const source = byModerator ? "admin" : post.review?.certainty === "presumed" ? "ai_presumed" : "ai_certain";
      const lead = byModerator
        ? messages.postRejectedByModerator
        : post.review?.certainty === "presumed"
          ? messages.postRejectedPresumed
          : messages.postRejectedCertain;
      return (
        <div role="status" className="flex flex-col gap-2 rounded-2xl bg-rose-50 p-4 text-left text-sm text-stone-800">
          <p className="font-medium">{messages.postRejectedTitle}</p>
          {post.review ? <ReviewSourceTag source={source} messages={messages} /> : null}
          {post.review?.ruleIds.length ? (
            <div>
              <p className="text-stone-600">{lead}</p>
              <ul className="list-disc pl-5">
                {post.review.ruleIds.map((rule) => (
                  <li key={rule}>{ruleLabel(ruleLabels, rule, post.review?.policyVersion ?? null)}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {post.review?.message ? <p>{post.review.message}</p> : null}
          <p className="text-stone-600">{byModerator ? messages.postRejectedByModeratorHint : messages.postRejectedHint}</p>
          <Link href="/rules" className="self-start text-xs text-emerald-800 underline underline-offset-2">
            {messages.linkRules}
          </Link>
          {byModerator ? null : (
            <button type="button" className={`${button} self-start`} disabled={busy} onClick={() => act("appeal")}>
              {messages.postAppeal}
            </button>
          )}
          {error ? (
            <p role="alert" className="text-rose-700">
              {error}
            </p>
          ) : null}
        </div>
      );
    }
    default:
      return null;
  }
}
