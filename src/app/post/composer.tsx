"use client";

import { useId, useState } from "react";
import type { MESSAGES } from "@/shared/i18n/messages";
import { createPostResponseSchema, type Language, type OwnPost } from "@/shared/posts/api";
import { pointUsage } from "@/shared/posts/points";
import { afterConflict, keyForSend, type DraftKeyState } from "@/client/posts/draft-key";

type Messages = (typeof MESSAGES)["ja"];
type BackgroundOption = { id: string; label: string; src: string; position: string };

const format = (text: string, n: number) => text.replace("{n}", String(n));

/**
 * The draft keeps one request key until it is accepted, so pressing Send again after a lost
 * response returns the same post instead of creating a second one (AC08, TD v0.5 §2).
 * The text is never cleared on an error.
 */
export function Composer({
  locale,
  limitPoints,
  messages,
  backgrounds,
}: {
  locale: Language;
  limitPoints: number;
  messages: Messages;
  backgrounds: BackgroundOption[];
}) {
  const [body, setBody] = useState("");
  const [backgroundId, setBackgroundId] = useState<string | null>(null);
  const [draftKey, setDraftKey] = useState<DraftKeyState>(() => ({ key: crypto.randomUUID(), sentPayload: null }));
  const [state, setState] = useState<"idle" | "sending" | "done">("idle");
  const [error, setError] = useState<string | null>(null);
  const [accepted, setAccepted] = useState<OwnPost | null>(null);
  const counterId = useId();
  const usage = pointUsage(body, limitPoints);
  const empty = usage.usedUnits === 0;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (empty || !usage.withinLimit || state === "sending") return;
    setState("sending");
    setError(null);
    const next = keyForSend(draftKey, JSON.stringify({ body, backgroundId }), () => crypto.randomUUID());
    setDraftKey(next);
    const key = next.key;
    try {
      const response = await fetch("/api/posts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ body, language: locale, requestKey: key, ...(backgroundId ? { backgroundId } : {}) }),
      });
      if (response.ok) {
        const parsed = createPostResponseSchema.safeParse(await response.json());
        if (!parsed.success) throw new Error("response");
        setAccepted(parsed.data.post);
        setState("done");
        return;
      }
      if (response.status === 409) {
        // The key belongs to an earlier send; the next press sends this text with a new key.
        setDraftKey(afterConflict(() => crypto.randomUUID()));
      }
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
    }
    setState("idle");
  }

  function startOver() {
    setBody("");
    setBackgroundId(null);
    setDraftKey({ key: crypto.randomUUID(), sentPayload: null });
    setAccepted(null);
    setState("idle");
  }

  if (state === "done" && accepted) {
    return (
      <div className="flex flex-col items-center gap-4 text-center">
        <p role="status" className="text-sm text-stone-700">
          {messages.postDone}
        </p>
        <button type="button" onClick={startOver} className="rounded-full border border-emerald-700 px-5 py-2 text-sm text-emerald-800">
          {messages.postNew}
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      {/* The draft is locked while it is being sent, so what was sent is what the user sees. */}
      <fieldset disabled={state === "sending"} className="flex flex-col gap-4">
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
      </fieldset>

      {error ? (
        <p role="alert" className="text-sm text-rose-700">
          {error}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={empty || !usage.withinLimit || state === "sending"}
        className="self-end rounded-full bg-emerald-700 px-6 py-3 text-sm font-medium text-white disabled:opacity-50"
      >
        {state === "sending" ? messages.postSending : messages.postSubmit}
      </button>
    </form>
  );
}
