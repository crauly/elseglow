"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { MESSAGES } from "@/shared/i18n/messages";
import {
  APPRECIATION_LIMIT_RANGE,
  POINT_LIMIT_RANGE,
  type AdminDecisionRequest,
  type AdminQueue,
  type Settings,
} from "@/shared/interactions";

type Messages = (typeof MESSAGES)["ja"];
export type RuleOption = { id: string; label: string };
type Notice = { text: string; tone: "ok" | "error" } | null;

const panel = "flex flex-col gap-3 rounded-2xl bg-white/90 p-4 text-sm";
const primary = "rounded-full bg-emerald-700 px-4 py-2 text-white disabled:opacity-50";
const secondary = "rounded-full border border-stone-400 px-4 py-2 text-stone-800 disabled:opacity-50";

/** One JSON request to an admin endpoint. The server decides; the screen only reports the answer. */
async function send(path: string, method: "POST" | "PUT", payload: unknown): Promise<Response> {
  return fetch(path, {
    method,
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

function NoticeLine({ notice }: { notice: Notice }) {
  if (!notice) return null;
  return (
    <p role={notice.tone === "error" ? "alert" : "status"} className={notice.tone === "error" ? "text-rose-700" : "text-stone-700"}>
      {notice.text}
    </p>
  );
}

/**
 * Moderator console. After a decision the server data is reloaded (router.refresh), so the screen
 * never keeps a state the database no longer has; a stale decision (409) changes nothing.
 */
export function AdminConsole({
  messages,
  queue,
  settings,
  rulesByVersion,
  activeRules,
}: {
  messages: Messages;
  queue: AdminQueue;
  settings: Settings;
  rulesByVersion: Record<number, RuleOption[]>;
  activeRules: { version: number; policy: string; examples: string };
}) {
  // Each history entry is labelled with the rules of the version it was decided under.
  const labelsByVersion: Record<number, Record<string, string>> = Object.fromEntries(
    Object.entries(rulesByVersion).map(([version, rules]) => [version, Object.fromEntries(rules.map((rule) => [rule.id, rule.label]))]),
  );
  return (
    <div className="flex flex-col gap-8">
      <section aria-labelledby="held-title" className="flex flex-col gap-3">
        <h2 id="held-title" className="font-medium">
          {messages.adminHeldTitle}
        </h2>
        {queue.held.length ? (
          queue.held.map((item) => (
            <HeldItem key={item.postId} item={item} rules={rulesByVersion[item.policyVersion] ?? []} labelsByVersion={labelsByVersion} messages={messages} />
          ))
        ) : (
          <p className="text-sm text-stone-600">{messages.adminHeldEmpty}</p>
        )}
      </section>
      <section aria-labelledby="reports-title" className="flex flex-col gap-3">
        <h2 id="reports-title" className="font-medium">
          {messages.adminReportsTitle}
        </h2>
        {queue.reports.length ? (
          queue.reports.map((report) => <ReportItem key={report.reportId} report={report} labelsByVersion={labelsByVersion} messages={messages} />)
        ) : (
          <p className="text-sm text-stone-600">{messages.adminReportsEmpty}</p>
        )}
      </section>
      <SettingsForm settings={settings} messages={messages} />
      <RulesForm active={activeRules} messages={messages} />
    </div>
  );
}

/** `invalidText` is what a 422 means for this form (malformed rules, or a value out of range). */
function useAction(messages: Messages, invalidText: string = messages.adminFailed) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  async function run(request: () => Promise<Response>, onOk: (response: Response) => Promise<Notice> | Notice) {
    setBusy(true);
    setNotice(null);
    try {
      const response = await request();
      if (response.ok) {
        setNotice(await onOk(response));
        router.refresh();
      } else if (response.status === 409 || response.status === 404) {
        setNotice({ text: messages.adminStale, tone: "error" });
        router.refresh();
      } else if (response.status === 422) {
        setNotice({ text: invalidText, tone: "error" });
      } else {
        setNotice({ text: messages.adminFailed, tone: "error" });
      }
    } catch {
      setNotice({ text: messages.adminFailed, tone: "error" });
    } finally {
      setBusy(false);
    }
  }
  return { busy, notice, setNotice, run };
}

type LabelsByVersion = Record<number, Record<string, string>>;

/** A post's review history, each entry's rules labelled from the version it was decided under. */
function History({ history, labelsByVersion, messages }: { history: AdminQueue["held"][number]["history"]; labelsByVersion: LabelsByVersion; messages: Messages }) {
  if (!history.length) return null;
  return (
    <details>
      <summary className="cursor-pointer text-xs text-stone-600">
        {messages.adminHistory} ({messages.adminTimeUtc})
      </summary>
      <ol className="mt-2 flex flex-col gap-2 text-xs text-stone-700">
        {history.map((entry, index) => (
          <li key={index}>
            <span>{entry.createdAt.slice(0, 16).replace("T", " ")}</span>
            {" · "}
            <span>{messages[`adminSource_${entry.source}`]}</span>
            {" · "}
            <span>{decisionLabel(entry.decision, messages)}</span>
            {entry.ruleIds.length ? (
              <span>{" · " + entry.ruleIds.map((id) => labelsByVersion[entry.policyVersion]?.[id] ?? id).join(", ")}</span>
            ) : null}
            {entry.reason ? <p className="text-stone-600">{entry.reason}</p> : null}
            {entry.message ? <p className="text-stone-600">{entry.message}</p> : null}
          </li>
        ))}
      </ol>
    </details>
  );
}

function HeldItem({
  item,
  rules,
  labelsByVersion,
  messages,
}: {
  item: AdminQueue["held"][number];
  rules: RuleOption[];
  labelsByVersion: LabelsByVersion;
  messages: Messages;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const { busy, notice, run } = useAction(messages);
  const decide = (request: AdminDecisionRequest) => run(() => send(`/api/admin/posts/${item.postId}/decision`, "POST", request), () => null);
  const trimmed = message.trim();
  return (
    <article className={panel}>
      <p lang={item.language} className="whitespace-pre-wrap text-base text-stone-900">
        {item.body}
      </p>
      {item.appealed ? <p className="text-xs font-medium text-amber-800">{messages.adminAppealed}</p> : null}
      <History history={item.history} labelsByVersion={labelsByVersion} messages={messages} />
      <fieldset className="flex flex-col gap-1">
        <legend className="mb-1 text-xs text-stone-600">{messages.adminRulesLegend}</legend>
        {rules.map((rule) => (
          <label key={rule.id} className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={selected.includes(rule.id)}
              onChange={(event) =>
                setSelected((current) => (event.target.checked ? [...current, rule.id] : current.filter((id) => id !== rule.id)))
              }
            />
            {rule.label}
          </label>
        ))}
      </fieldset>
      <label className="flex flex-col gap-1">
        <span className="text-xs text-stone-600">{messages.adminMessage}</span>
        <textarea value={message} maxLength={500} rows={2} onChange={(event) => setMessage(event.target.value)} className="rounded-lg border border-stone-300 p-2" />
      </label>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={primary} disabled={busy} onClick={() => decide({ decision: "publish", revision: item.revision, ...(trimmed ? { message: trimmed } : {}) })}>
          {messages.adminPublish}
        </button>
        <button
          type="button"
          className={secondary}
          disabled={busy || !selected.length}
          onClick={() => decide({ decision: "reject", revision: item.revision, ruleIds: selected, ...(trimmed ? { message: trimmed } : {}) })}
        >
          {messages.adminReject}
        </button>
      </div>
      <NoticeLine notice={notice} />
    </article>
  );
}

function decisionLabel(decision: string, messages: Messages): string {
  switch (decision) {
    case "publish":
    case "reject":
    case "hold":
    case "appeal":
    case "unpublish":
      return messages[`adminDecision_${decision}`];
    default:
      return decision;
  }
}

function ReportItem({
  report,
  labelsByVersion,
  messages,
}: {
  report: AdminQueue["reports"][number];
  labelsByVersion: LabelsByVersion;
  messages: Messages;
}) {
  const { busy, notice, run } = useAction(messages);
  const resolve = (resolution: "kept" | "unpublished") =>
    run(() => send(`/api/admin/reports/${report.reportId}/resolution`, "POST", { resolution }), () => null);
  const status = report.postStatus;
  const statusLabel =
    status === "reviewing" || status === "published" || status === "rejected" || status === "held" || status === "unpublished" || status === "deleted"
      ? messages[`status_${status}`]
      : status;
  return (
    <article className={panel}>
      <p className="whitespace-pre-wrap text-base text-stone-900">{report.body}</p>
      <p className="text-xs text-stone-600">
        {messages.adminReportReason}: {messages[`report_${report.reason}`]} · {statusLabel}
      </p>
      <History history={report.history} labelsByVersion={labelsByVersion} messages={messages} />
      <div className="flex flex-wrap gap-2">
        <button type="button" className={secondary} disabled={busy} onClick={() => resolve("kept")}>
          {messages.adminKeep}
        </button>
        {status === "published" ? (
          <button type="button" className={primary} disabled={busy} onClick={() => resolve("unpublished")}>
            {messages.adminUnpublish}
          </button>
        ) : null}
      </div>
      <NoticeLine notice={notice} />
    </article>
  );
}

function SettingsForm({ settings, messages }: { settings: Settings; messages: Messages }) {
  const [points, setPoints] = useState(String(settings.postPointLimit));
  const [thanks, setThanks] = useState(String(settings.appreciationLimitPerPost));
  const { busy, notice, setNotice, run } = useAction(messages);
  return (
    <section aria-labelledby="settings-title">
      <form
        className={panel}
        onSubmit={(event) => {
          event.preventDefault();
          const payload = { postPointLimit: Number(points), appreciationLimitPerPost: Number(thanks) };
          if (!Number.isInteger(payload.postPointLimit) || !Number.isInteger(payload.appreciationLimitPerPost)) {
            setNotice({ text: messages.adminFailed, tone: "error" });
            return;
          }
          void run(() => send("/api/admin/settings", "PUT", payload), () => ({ text: messages.adminSaved, tone: "ok" }));
        }}
      >
        <h2 id="settings-title" className="font-medium">
          {messages.adminSettingsTitle}
        </h2>
        <label className="flex flex-col gap-1">
          <span className="text-xs text-stone-600">{messages.adminPointLimit}</span>
          <input type="number" required min={POINT_LIMIT_RANGE.min} max={POINT_LIMIT_RANGE.max} step={1} value={points} onChange={(event) => setPoints(event.target.value)} className="rounded-lg border border-stone-300 p-2" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs text-stone-600">{messages.adminThanksLimit}</span>
          <input type="number" required min={APPRECIATION_LIMIT_RANGE.min} max={APPRECIATION_LIMIT_RANGE.max} step={1} value={thanks} onChange={(event) => setThanks(event.target.value)} className="rounded-lg border border-stone-300 p-2" />
        </label>
        <button type="submit" className={`${primary} self-start`} disabled={busy}>
          {messages.adminSave}
        </button>
        <NoticeLine notice={notice} />
      </form>
    </section>
  );
}

function RulesForm({ active, messages }: { active: { version: number; policy: string; examples: string }; messages: Messages }) {
  const [policy, setPolicy] = useState(active.policy);
  const [examples, setExamples] = useState(active.examples);
  const { busy, notice, setNotice, run } = useAction(messages, messages.adminRulesInvalid);
  return (
    <section aria-labelledby="rules-title">
      <form
        className={panel}
        onSubmit={(event) => {
          event.preventDefault();
          let payload: { policy: unknown; examples: unknown };
          try {
            payload = { policy: JSON.parse(policy), examples: JSON.parse(examples) };
          } catch {
            setNotice({ text: messages.adminRulesInvalid, tone: "error" });
            return;
          }
          void run(
            () => send("/api/admin/rules", "POST", payload),
            async (response) => {
              const body: unknown = await response.json().catch(() => null);
              const version = typeof body === "object" && body !== null && "version" in body ? String(body.version) : "";
              return { text: messages.adminRulesAdded.replace("{n}", version), tone: "ok" };
            },
          );
        }}
      >
        <h2 id="rules-title" className="font-medium">
          {messages.adminRulesTitle}
        </h2>
        <p className="text-xs text-stone-600">{messages.adminRulesHint.replace("{n}", String(active.version))}</p>
        <label className="flex flex-col gap-1">
          <span className="text-xs text-stone-600">{messages.adminRulesPolicy}</span>
          <textarea value={policy} rows={10} spellCheck={false} onChange={(event) => setPolicy(event.target.value)} className="rounded-lg border border-stone-300 p-2 font-mono text-xs" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs text-stone-600">{messages.adminRulesExamples}</span>
          <textarea value={examples} rows={6} spellCheck={false} onChange={(event) => setExamples(event.target.value)} className="rounded-lg border border-stone-300 p-2 font-mono text-xs" />
        </label>
        <button type="submit" className={`${primary} self-start`} disabled={busy}>
          {messages.adminRulesSubmit}
        </button>
        <NoticeLine notice={notice} />
      </form>
    </section>
  );
}
