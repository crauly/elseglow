import Link from "next/link";
import { Suspense } from "react";
import { db } from "@/server/db/client";
import { viewer } from "@/server/http/viewer";
import { publicRules } from "@/server/services/rules";
import { t } from "@/shared/i18n/messages";
import { BrandHeader, Shell } from "../_components/shell";

/**
 * Public rules (AC06, AC07, AC11, AC13): the purpose, what cannot be published, how a post is
 * checked, what happens when the AI cannot decide, and how to rewrite or appeal. No login. The
 * criteria come from the active moderation_rules version the review applies; the AI instructions
 * and examples are never shown.
 */
export default function RulesPage() {
  return (
    <Suspense fallback={<BrandHeader compact />}>
      <RulesScreen />
    </Suspense>
  );
}

const section = "flex flex-col gap-2 rounded-2xl bg-white/90 p-4 text-sm text-stone-700";
const heading = "text-base font-medium text-stone-800";

async function RulesScreen() {
  const { actor, locale } = await viewer();
  const rules = await publicRules(db(), locale);
  const signedIn = actor.kind === "account";
  return (
    <Shell locale={locale} signedIn={signedIn} admin={signedIn && actor.role === "admin"} current="info">
      <article lang={locale} className="flex flex-col gap-4">
        <h1 className="text-center text-lg font-medium text-stone-800">{t(locale, "rulesTitle")}</h1>
        <p className="text-sm text-stone-700">{t(locale, "rulesIntro")}</p>
        <p className="text-center text-xs text-stone-500">{t(locale, "rulesVersion", { n: rules.version })}</p>
        <section aria-labelledby="rules-purpose" className={section}>
          <h2 id="rules-purpose" className={heading}>
            {t(locale, "rulesPurposeTitle")}
          </h2>
          <p>{rules.purpose}</p>
          <p className="text-stone-600">{t(locale, "rulesPurposeNote")}</p>
        </section>
        <section aria-labelledby="rules-forbidden" className={section}>
          <h2 id="rules-forbidden" className={heading}>
            {t(locale, "rulesForbiddenTitle")}
          </h2>
          <ul className="list-disc pl-5">
            {rules.rules.map((label) => (
              <li key={label}>{label}</li>
            ))}
          </ul>
          <h3 className="mt-2 font-medium text-stone-800">{t(locale, "rulesFormatTitle")}</h3>
          <ul className="list-disc pl-5">
            {rules.formatRules.map((label) => (
              <li key={label}>{label}</li>
            ))}
            <li>{t(locale, "rulesLength", { n: rules.pointLimit })}</li>
          </ul>
        </section>
        <section aria-labelledby="rules-how" className={section}>
          <h2 id="rules-how" className={heading}>
            {t(locale, "rulesHowTitle")}
          </h2>
          <ol className="flex list-decimal flex-col gap-1 pl-5">
            <li>{t(locale, "rulesHowFormat")}</li>
            <li>{t(locale, "rulesHowAi")}</li>
            <li>{t(locale, "rulesHowReasons")}</li>
          </ol>
        </section>
        <section aria-labelledby="rules-unsure" className={section}>
          <h2 id="rules-unsure" className={heading}>
            {t(locale, "rulesUnsureTitle")}
          </h2>
          <p>{t(locale, "rulesUnsureHold")}</p>
          <p>{t(locale, "rulesUnsureFail")}</p>
        </section>
        <section aria-labelledby="rules-after" className={section}>
          <h2 id="rules-after" className={heading}>
            {t(locale, "rulesAfterTitle")}
          </h2>
          <p>{t(locale, "rulesAfterRevise")}</p>
          <p>{t(locale, "rulesAfterAppeal")}</p>
          <p>{t(locale, "rulesAfterReport")}</p>
          <p>{t(locale, "rulesAfterPublished")}</p>
        </section>
        <p className="text-center text-sm">
          <Link href="/guide" className="text-emerald-800 underline underline-offset-2">
            {t(locale, "linkGuide")}
          </Link>
        </p>
      </article>
    </Shell>
  );
}
