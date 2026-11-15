"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { RubyText } from "@/app/_components/ruby-text";
import type { MESSAGES } from "@/shared/i18n/messages";
import { SHIORI_BACKING, type ShioriBackground } from "@/shared/shiori/backgrounds";
import type { RubySegment } from "@/shared/shiori/ruby";
import { adminPreviewSrc, fitsUploadLimit, uploadOutcome, type AdminShioriBackground, type ShioriImageProblem } from "@/shared/shiori/upload";

type Messages = (typeof MESSAGES)["ja"];
type Notice = { text: string; tone: "ok" | "error" } | null;
export type PreviewSample = { text: RubySegment[]; language: "ja" | "en"; author: RubySegment[]; work: RubySegment[] };

const panel = "flex flex-col gap-3 rounded-2xl bg-white/90 p-4 text-sm";
const secondary = "rounded-full border border-stone-400 px-3 py-1 text-stone-800 disabled:opacity-50";
const problemText = (messages: Messages, problem: ShioriImageProblem) => messages[`adminShioriProblem_${problem}`];
// The admin screen shows times in UTC, like the rest of the console.
const utc = (iso: string) => `${iso.slice(0, 16).replace("T", " ")} UTC`;

/**
 * Backgrounds of 言の葉のしおり (ADR-004 5.1). The file goes to the server as the raw body; the
 * server converts and checks it again. After every change the server data is reloaded.
 */
export function ShioriBackgroundsPanel({
  messages,
  items,
  builtIn,
  sample,
}: {
  messages: Messages;
  items: AdminShioriBackground[];
  builtIn: ShioriBackground[];
  sample: PreviewSample;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [preview, setPreview] = useState<string | null>(null);

  async function upload(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    // Checked before sending, so a large file is never uploaded (SB-13).
    if (!fitsUploadLimit(file.size)) {
      setNotice({ text: problemText(messages, "image_too_large"), tone: "error" });
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const response = await fetch("/api/admin/shiori-backgrounds", { method: "POST", credentials: "same-origin", body: file });
      const body: unknown = await response.json().catch(() => null);
      const outcome = uploadOutcome(response.status, body);
      if (outcome.kind === "added") setNotice({ text: messages.adminShioriAdded, tone: "ok" });
      else if (outcome.kind === "duplicate") setNotice({ text: messages.adminShioriDuplicate, tone: "ok" });
      else if (outcome.kind === "refused") setNotice({ text: problemText(messages, outcome.problem), tone: "error" });
      else setNotice({ text: messages.adminFailed, tone: "error" });
      router.refresh();
    } catch {
      setNotice({ text: messages.adminFailed, tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  async function change(id: string, method: "PATCH" | "DELETE", enabled?: boolean) {
    if (method === "DELETE" && !window.confirm(messages.adminShioriDeleteConfirm)) return;
    setBusy(true);
    setNotice(null);
    try {
      const response = await fetch(`/api/admin/shiori-backgrounds/${encodeURIComponent(id)}`, {
        method,
        credentials: "same-origin",
        ...(method === "PATCH" ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify({ enabled }) } : {}),
      });
      if (response.status === 404) setNotice({ text: messages.adminStale, tone: "error" });
      else if (!response.ok) setNotice({ text: messages.adminFailed, tone: "error" });
      if (method === "DELETE" && preview === adminPreviewSrc(id)) setPreview(null);
      router.refresh();
    } catch {
      setNotice({ text: messages.adminFailed, tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="shiori-backgrounds-title" className="flex flex-col gap-3" data-testid="shiori-backgrounds-admin">
      <h2 id="shiori-backgrounds-title" className="font-medium">
        {messages.adminShioriTitle}
      </h2>
      <div className={panel}>
        <p className="text-stone-700">{messages.adminShioriHint}</p>
        <label className="flex flex-col gap-2">
          <span>{messages.adminShioriUpload}</span>
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            disabled={busy}
            onChange={(event) => void upload(event.currentTarget)}
            className="text-stone-800 file:mr-3 file:rounded-full file:border file:border-stone-400 file:bg-white file:px-3 file:py-1"
          />
        </label>
        <p aria-live="polite" className="min-h-5">
          {notice ? (
            <span role={notice.tone === "error" ? "alert" : "status"} className={notice.tone === "error" ? "text-rose-700" : "text-stone-700"}>
              {notice.text}
            </span>
          ) : null}
        </p>
      </div>

      {preview ? <Preview src={preview} sample={sample} messages={messages} onClose={() => setPreview(null)} /> : null}

      <div className={panel}>
        <h3 className="font-medium">{messages.adminShioriAddedList}</h3>
        {items.length ? (
          <ul className="flex flex-col gap-3">
            {items.map((item) => (
              <li key={item.id} className="flex gap-3" data-testid="shiori-added-background">
                {/* eslint-disable-next-line @next/next/no-img-element -- served by an admin-only route, not optimizable */}
                <img src={adminPreviewSrc(item.id)} alt="" width={64} height={Math.round((64 * item.height) / item.width)} className="h-24 w-16 rounded object-cover" />
                <div className="flex flex-1 flex-col gap-2">
                  <p>
                    <span className={item.enabled ? "font-medium text-emerald-800" : "text-stone-700"}>{item.enabled ? messages.adminShioriOn : messages.adminShioriOff}</span>
                    <span className="ml-2 text-xs text-stone-600">{messages.adminShioriAddedAt.replace("{time}", utc(item.createdAt))}</span>
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className={secondary} disabled={busy} onClick={() => setPreview(adminPreviewSrc(item.id))}>
                      {messages.adminShioriPreview}
                    </button>
                    <button type="button" className={secondary} disabled={busy} onClick={() => void change(item.id, "PATCH", !item.enabled)}>
                      {item.enabled ? messages.adminShioriDisable : messages.adminShioriEnable}
                    </button>
                    <button type="button" className={`${secondary} border-rose-300 text-rose-800`} disabled={busy} onClick={() => void change(item.id, "DELETE")}>
                      {messages.adminShioriDelete}
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-stone-600">{messages.adminShioriEmpty}</p>
        )}
      </div>

      <div className={panel}>
        <h3 className="font-medium">{messages.adminShioriBuiltIn}</h3>
        <ul className="grid grid-cols-5 gap-2">
          {builtIn.map((background) => (
            <li key={background.id}>
              <button type="button" className="block w-full" onClick={() => setPreview(background.src)} aria-label={`${messages.adminShioriPreview}: ${background.id}`}>
                {/* eslint-disable-next-line @next/next/no-img-element -- static thumbnails of the built-in backgrounds */}
                <img src={background.src} alt="" width={64} height={114} className="h-24 w-full rounded object-cover" />
              </button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** How the words look on this background, with the same backing as the page (ADR-004 4.3). */
function Preview({ src, sample, messages, onClose }: { src: string; sample: PreviewSample; messages: Messages; onClose: () => void }) {
  return (
    <div className="flex flex-col gap-2" data-testid="shiori-preview">
      <div className="relative flex min-h-96 flex-col items-center overflow-hidden rounded-2xl px-4 py-6">
        <div aria-hidden="true" className="absolute inset-0 bg-cover bg-center" style={{ backgroundImage: `url(${src})` }} />
        <p className={`relative mb-4 rounded-2xl px-5 py-2 text-center shadow-sm ${SHIORI_BACKING}`}>
          <span lang="en" className="block text-base tracking-widest text-stone-800">
            {messages.shioriTitleEn}
          </span>
          <span lang="ja" className="block text-xs tracking-widest text-stone-700">
            {messages.shioriTitleJa}
          </span>
        </p>
        <figure className={`relative w-full rounded-2xl border border-white/60 px-5 pt-6 pb-4 shadow-sm ${SHIORI_BACKING}`}>
          <blockquote lang={sample.language} className="whitespace-pre-line text-base leading-loose text-stone-800">
            <RubyText segments={sample.text} />
          </blockquote>
          <figcaption className="mt-4 text-right text-sm text-stone-700">
            <RubyText segments={sample.author} /> / <RubyText segments={sample.work} />
          </figcaption>
        </figure>
      </div>
      <button type="button" className={`${secondary} self-end`} onClick={onClose}>
        {messages.adminShioriPreviewClose}
      </button>
    </div>
  );
}
