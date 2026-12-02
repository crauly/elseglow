"use client";

import { useState } from "react";
import type { MESSAGES } from "@/shared/i18n/messages";
import { ThanksGlow } from "./thanks-glow";
import { REACTION_CODES, REPORT_REASONS, type ReactionCode, type ReportReason } from "@/shared/interactions";

type Messages = (typeof MESSAGES)["ja"];

/** Maps an answer to the reader's message. 409 on a thank-you is the limit (AC10), not an error. */
function outcome(status: number, sent: string, messages: Messages): { text: string; tone: "ok" | "error" } {
  if (status === 204) return { text: sent, tone: "ok" };
  if (status === 409) return { text: messages.thanksLimit, tone: "ok" };
  if (status === 404) return { text: messages.interactionGone, tone: "error" };
  if (status === 401) return { text: messages.postErrorSession, tone: "error" };
  return { text: messages.interactionFailed, tone: "error" };
}

/**
 * Fixed thank-yous (AC10) and a report with a reason (AC11) for a signed-in reader. Nothing here
 * shows counts or who else reacted; the server decides the limit and whether the post is readable.
 * Rendered with `key={postId}` so its state starts fresh for each post.
 */
export function PostActions({ postId, messages }: { postId: string; messages: Messages }) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; tone: "ok" | "error" } | null>(null);
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [reported, setReported] = useState(false);
  // Only a thank-you the server accepted (204) lights the lamp; a limit (409) or a failure never does.
  const [lit, setLit] = useState(0);

  async function send(path: "thanks" | "report", payload: { reaction: ReactionCode } | { reason: ReportReason }) {
    setBusy(true);
    setNotice(null);
    try {
      const response = await fetch(`/api/posts/${postId}/${path}`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = outcome(response.status, path === "thanks" ? messages.thanksSent : messages.reportSent, messages);
      if (path === "report" && response.status === 204) setReported(true);
      if (path === "thanks" && response.status === 204) setLit((count) => count + 1);
      setNotice(result);
    } catch {
      setNotice({ text: messages.interactionFailed, tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  const chip = "rounded-full border border-emerald-700 bg-white/90 px-3 py-1.5 text-sm text-emerald-900 disabled:opacity-50";
  return (
    <div className="flex w-full flex-col items-center gap-3">
      <fieldset className="flex flex-col items-center gap-2">
        <legend className="mb-2 w-full text-center text-xs text-stone-600">{messages.thanksLegend}</legend>
        <div className="flex flex-wrap justify-center gap-2">
          {REACTION_CODES.map((code) => (
            <button key={code} type="button" className={chip} disabled={busy} onClick={() => send("thanks", { reaction: code })}>
              {messages[`reaction_${code}`]}
            </button>
          ))}
        </div>
      </fieldset>
      {/* The light has its own small zone above the notice, so it never covers the words. It appears
          together with the notice of an accepted thank-you, so it moves nothing that was already shown. */}
      {lit > 0 ? (
        <div aria-hidden="true" className="relative h-10 w-full">
          <span className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2">
            <ThanksGlow key={lit} />
          </span>
        </div>
      ) : null}
      {notice ? (
        <p role={notice.tone === "error" ? "alert" : "status"} className={`text-center text-sm ${notice.tone === "error" ? "text-rose-700" : "text-stone-700"}`}>
          {notice.text}
        </p>
      ) : null}
      {reported ? null : (
        <details className="w-full text-sm text-stone-600">
          <summary className="cursor-pointer text-center text-xs underline underline-offset-2">{messages.reportOpen}</summary>
          <form
            className="mt-3 flex flex-col gap-2 rounded-2xl bg-white/90 p-4"
            onSubmit={(event) => {
              event.preventDefault();
              if (reason) void send("report", { reason });
            }}
          >
            <fieldset className="flex flex-col gap-1">
              <legend className="mb-1 text-xs text-stone-600">{messages.reportLegend}</legend>
              {REPORT_REASONS.map((code) => (
                <label key={code} className="flex items-center gap-2 text-stone-800">
                  <input type="radio" name={`report-${postId}`} value={code} checked={reason === code} onChange={() => setReason(code)} />
                  {messages[`report_${code}`]}
                </label>
              ))}
            </fieldset>
            <button type="submit" disabled={busy || !reason} className="self-end rounded-full border border-stone-400 px-4 py-1.5 text-stone-800 disabled:opacity-50">
              {messages.reportSubmit}
            </button>
          </form>
        </details>
      )}
    </div>
  );
}
