"use client";

import { useId, useState } from "react";
import type { MESSAGES } from "@/shared/i18n/messages";
import { ruleLabel } from "@/shared/moderation/labels";
import { createPostResponseSchema, formatErrorSchema, type Language, type OwnPost } from "@/shared/posts/api";
import { pointUsage } from "@/shared/posts/points";
import { afterConflict, keyForSend, type DraftKeyState } from "@/client/posts/draft-key";
import { ReviewOutcome, type RuleLabels } from "../_components/review-outcome";
import { PostSentLight } from "../_components/light-effects";
import { ReviewSourceTag } from "../_components/review-source";
import { postLightFor } from "@/shared/ui/post-light";

type Messages = (typeof MESSAGES)["ja"];
type BackgroundOption = { id: string; label: string; src: string; position: string };

const format = (text: string, n: number) => text.replace("{n}", String(n));

/**
 * The draft keeps one request key until it is accepted, so pressing Send again after a lost
 * response returns the same post instead of creating a second one (AC08, TD v0.5 §2).
 * The text is never cleared on an error or a rejection (AC05, AC07).
 */
export function Composer({
  locale,
  limitPoints,
  messages,
  backgrounds,
  ruleLabels,
  revising,
}: {
  locale: Language;
  limitPoints: number;
  messages: Messages;
  backgrounds: BackgroundOption[];
  ruleLabels: RuleLabels;
  /** A rejected post of the owner being revised (from the history), if any. */
  revising: OwnPost | null;
}) {
  const [body, setBody] = useState(revising?.body ?? "");
  const [backgroundId, setBackgroundId] = useState<string | null>(null);
  const [draftKey, setDraftKey] = useState<DraftKeyState>(() => ({ key: crypto.randomUUID(), sentPayload: null }));
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [formatRules, setFormatRules] = useState<string[]>([]);
  // The post this draft belongs to, once the server has it: its review outcome is shown.
  const [post, setPost] = useState<OwnPost | null>(revising);
  // Counts posts the server accepted in this composer; each one plays the light once (new key).
  const [delivered, setDelivered] = useState(0);
  const counterId = useId();
  const usage = pointUsage(body, limitPoints);
  const empty = usage.usedUnits === 0;
  const isRevision = post?.status === "rejected";

  async function send(url: string, payload: unknown, onConflict?: () => void) {
    setSending(true);
    setError(null);
    setFormatRules([]);
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(payload),
      });
      const json: unknown = await response.json().catch(() => null);
      if (response.ok) {
        const parsed = createPostResponseSchema.safeParse(json);
        if (!parsed.success) throw new Error("response");
        setPost(parsed.data.post);
        if (postLightFor(parsed.data.post.status)) setDelivered((count) => count + 1);
        if (parsed.data.post.status === "rejected") setBody(parsed.data.post.body);
        return;
      }
      const formatError = formatErrorSchema.safeParse(json);
      if (formatError.success) {
        setFormatRules(formatError.data.rules);
        return;
      }
      if (response.status === 409) onConflict?.();
      setError(
        response.status === 401
          ? messages.postErrorSession
          : response.status === 409
            ? messages.postErrorConflict
            : response.status === 422
              ? messages.postErrorInvalid
              : messages.postErrorNetwork,
      );
    } catch {
      setError(messages.postErrorNetwork);
    } finally {
      setSending(false);
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (empty || !usage.withinLimit || sending) return;
    if (isRevision && post) {
      await send(`/api/posts/${post.id}/revise`, { body });
      return;
    }
    const next = keyForSend(draftKey, JSON.stringify({ body, backgroundId }), () => crypto.randomUUID());
    setDraftKey(next);
    await send(
      "/api/posts",
      { body, language: locale, requestKey: next.key, ...(backgroundId ? { backgroundId } : {}) },
      () => setDraftKey(afterConflict(() => crypto.randomUUID())),
    );
  }

  function startOver() {
    setBody("");
    setBackgroundId(null);
    setDraftKey({ key: crypto.randomUUID(), sentPayload: null });
    setPost(null);
    setError(null);
    setFormatRules([]);
  }

  // A post that is no longer an editable draft: show its outcome and actions.
  if (post && post.status !== "rejected") {
    return (
      <div className="flex flex-col items-center gap-4 text-center">
        {/* A fixed zone for the light above the outcome, so it never covers the words and nothing moves. */}
        <div aria-hidden="true" className="relative h-12 w-full">
          {delivered > 0 ? (
            <span className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2">
              <PostSentLight key={delivered} />
            </span>
          ) : null}
        </div>
        <ReviewOutcome post={post} messages={messages} ruleLabels={ruleLabels} onChange={setPost} />
        <button type="button" onClick={startOver} className="rounded-full border border-emerald-700 px-5 py-2 text-sm text-emerald-800">
          {messages.postNew}
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      {post?.status === "rejected" ? <ReviewOutcome post={post} messages={messages} ruleLabels={ruleLabels} onChange={setPost} /> : null}
      {/* The draft is locked while it is being sent, so what was sent is what the user sees. */}
      <fieldset disabled={sending} className="flex flex-col gap-4">
        <textarea
          value={body}
          onChange={(event) => setBody(event.target.value)}
          placeholder={messages.postPlaceholder}
          aria-label={messages.postTitle}
          aria-describedby={counterId}
          rows={4}
          className="w-full resize-none rounded-2xl border border-stone-300 bg-white p-4 text-base leading-relaxed"
        />
        <p id={counterId} aria-live="polite" className={`text-right text-sm ${usage.withinLimit ? "text-stone-600" : "text-rose-700"}`}>
          {usage.withinLimit
            ? format(messages.postRemaining, usage.remainingPoints)
            : format(messages.postOver, Math.max(1, Math.ceil((usage.usedUnits - usage.limitUnits) / 3)))}
        </p>

        {isRevision ? null : (
          <fieldset>
            <legend className="mb-2 text-sm text-stone-700">{messages.postBackground}</legend>
            <div className="grid grid-cols-4 gap-2">
              <label className={`flex aspect-[3/4] cursor-pointer items-center justify-center rounded-xl border text-xs ${backgroundId === null ? "border-emerald-700 ring-2 ring-emerald-700" : "border-stone-300"}`}>
                <input type="radio" name="background" className="sr-only" checked={backgroundId === null} onChange={() => setBackgroundId(null)} />
                {messages.postBackgroundAuto}
              </label>
              {backgrounds.map((background) => (
                <label
                  key={background.id}
                  title={background.label}
                  className={`aspect-[3/4] cursor-pointer rounded-xl border bg-cover ${backgroundId === background.id ? "border-emerald-700 ring-2 ring-emerald-700" : "border-stone-300"}`}
                  style={{ backgroundImage: `url(${background.src})`, backgroundPosition: background.position }}
                >
                  <input
                    type="radio"
                    name="background"
                    className="sr-only"
                    aria-label={background.label}
                    checked={backgroundId === background.id}
                    onChange={() => setBackgroundId(background.id)}
                  />
                </label>
              ))}
            </div>
          </fieldset>
        )}
      </fieldset>

      {formatRules.length ? (
        <div role="alert" className="rounded-2xl bg-amber-50 p-4 text-sm text-stone-800">
          <ReviewSourceTag source="format" messages={messages} />
          <p className="mt-2">{messages.formatIntro}</p>
          <ul className="mt-2 list-disc pl-5">
            {formatRules.map((rule) => (
              <li key={rule}>{ruleLabel(ruleLabels, rule, null)}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-rose-700">
          {error}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={empty || !usage.withinLimit || sending}
        className="self-end rounded-full bg-emerald-700 px-6 py-3 text-sm font-medium text-white disabled:opacity-50"
      >
        {sending ? messages.postSending : isRevision ? messages.postReviseSubmit : messages.postSubmit}
      </button>
    </form>
  );
}
