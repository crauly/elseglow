import type { MESSAGES } from "@/shared/i18n/messages";

type Messages = (typeof MESSAGES)["ja"];

/**
 * Who reached a decision, and how sure it is, as recorded: a fixed format rule, the AI (certain or
 * presumed) or a moderator. The wording never claims more certainty than the stored decision has.
 */
export type ReviewSource = "format" | "ai_certain" | "ai_presumed" | "admin";

const STYLE: Record<ReviewSource, string> = {
  format: "border-amber-300 bg-amber-50",
  ai_certain: "border-rose-300 bg-white",
  ai_presumed: "border-amber-300 bg-white",
  admin: "border-stone-400 bg-white",
};

const TEXT: Record<ReviewSource, { label: keyof Messages; note: keyof Messages }> = {
  format: { label: "reviewSourceFormat", note: "reviewSourceFormatNote" },
  ai_certain: { label: "reviewSourceAiCertain", note: "reviewSourceAiCertainNote" },
  ai_presumed: { label: "reviewSourceAiPresumed", note: "reviewSourceAiPresumedNote" },
  admin: { label: "reviewSourceAdmin", note: "reviewSourceAdminNote" },
};

export function ReviewSourceTag({ source, messages }: { source: ReviewSource; messages: Messages }) {
  return (
    <div className={`flex flex-col gap-0.5 rounded-lg border px-3 py-2 text-xs ${STYLE[source]}`}>
      <p className="font-medium text-stone-800">{messages[TEXT[source].label]}</p>
      <p className="text-stone-600">{messages[TEXT[source].note]}</p>
    </div>
  );
}
