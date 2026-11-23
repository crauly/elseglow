import Link from "next/link";
import { Suspense } from "react";
import { viewer } from "@/server/http/viewer";
import { MESSAGES, t } from "@/shared/i18n/messages";
import type { Language } from "@/shared/posts/api";
import { PostCard } from "../_components/post-card";
import { ReviewSourceTag } from "../_components/review-source";
import { BrandHeader, Shell } from "../_components/shell";

/**
 * A read-only guide for first-time visitors: reading, writing, the check before publishing and the
 * explanation of a decision. Everything here is static illustration, labelled as such; nothing is
 * posted, checked or stored, and no API is called.
 */
export default function GuidePage() {
  return (
    <Suspense fallback={<BrandHeader compact />}>
      <GuideScreen />
    </Suspense>
  );
}

const section = "flex flex-col gap-3 rounded-2xl bg-white/90 p-4 text-sm text-stone-700";
const heading = "text-base font-medium text-stone-800";

function SampleTag({ locale, id }: { locale: Language; id?: string }) {
  return <p id={id} className="self-center rounded-full border border-stone-300 bg-white px-3 py-0.5 text-xs text-stone-600">{t(locale, "guideSampleTag")}</p>;
}

async function GuideScreen() {
  const { actor, locale } = await viewer();
  const messages = MESSAGES[locale];
  const signedIn = actor.kind === "account";
  return (
    <Shell locale={locale} signedIn={signedIn} admin={signedIn && actor.role === "admin"} current="info">
      <article lang={locale} className="flex flex-col gap-4">
        <h1 className="text-center text-lg font-medium text-stone-800">{messages.guideTitle}</h1>
        <p className="text-sm text-stone-700">{messages.guideIntro}</p>
        <section aria-labelledby="guide-read" className={section}>
          <h2 id="guide-read" className={heading}>
            {messages.guideReadTitle}
          </h2>
          <p>{messages.guideReadBody}</p>
          <SampleTag locale={locale} />
          <PostCard backgroundId="bg-morning" lang={locale}>
            {messages.guideReadSample}
          </PostCard>
        </section>
        <section aria-labelledby="guide-write" className={section}>
          <h2 id="guide-write" className={heading}>
            {messages.guideWriteTitle}
          </h2>
          <p>{messages.guideWriteBody}</p>
        </section>
        <section aria-labelledby="guide-review" className={section}>
          <h2 id="guide-review" className={heading}>
            {messages.guideReviewTitle}
          </h2>
          <p>{messages.guideReviewBody}</p>
        </section>
        <section aria-labelledby="guide-explain" className={section}>
          <h2 id="guide-explain" className={heading}>
            {messages.guideExplainTitle}
          </h2>
          <p>{messages.guideExplainBody}</p>
          <SampleTag locale={locale} id="guide-explain-sample" />
          {/* A static picture of the owner's view of a rejection; not a real post or review. The visible
              "Illustration" label names the group for screen readers. */}
          <div role="group" aria-labelledby="guide-explain-sample" className="flex flex-col gap-2 rounded-2xl bg-rose-50 p-4 text-left text-sm text-stone-800">
            <p className="font-medium">{messages.postRejectedTitle}</p>
            <ReviewSourceTag source="ai_presumed" messages={messages} />
            <div>
              <p className="text-stone-600">{messages.postRejectedPresumed}</p>
              <ul className="list-disc pl-5">
                <li>{messages.guideExplainSampleRule}</li>
              </ul>
            </div>
            <p>{messages.guideExplainSampleMessage}</p>
          </div>
          <p>{messages.guideAfterBody}</p>
        </section>
        <section aria-labelledby="guide-thanks" className={section}>
          <h2 id="guide-thanks" className={heading}>
            {messages.guideThanksTitle}
          </h2>
          <p>{messages.guideThanksBody}</p>
        </section>
        <div className="flex flex-wrap items-center justify-center gap-3 text-sm">
          <Link href="/" className="rounded-full bg-emerald-700 px-5 py-2 font-medium text-white">
            {messages.guideStart}
          </Link>
          <Link href="/rules" className="text-emerald-800 underline underline-offset-2">
            {messages.linkRules}
          </Link>
        </div>
      </article>
    </Shell>
  );
}
