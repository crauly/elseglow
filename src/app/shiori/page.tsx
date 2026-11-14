import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { viewer } from "@/server/http/viewer";
import { t } from "@/shared/i18n/messages";
import { SHIORI_ENTRIES, shioriAvailable } from "@/shared/shiori/entries";
import { pickEntry, shioriView } from "@/shared/shiori/pick";
import { BrandHeader, Shell } from "../_components/shell";

/**
 * 言の葉のしおり (ADR-003): one word from the past at random, no login. Words, author and work,
 * era, and whether the text is a translation; nothing else. Static data only.
 */
export default function ShioriPage({ searchParams }: PageProps<"/shiori">) {
  // Decided from the static list before any request data: below the threshold there is no page.
  if (!shioriAvailable()) notFound();
  return (
    <Suspense fallback={<BrandHeader compact />}>
      <ShioriScreen searchParams={searchParams} />
    </Suspense>
  );
}

async function ShioriScreen({ searchParams }: Pick<PageProps<"/shiori">, "searchParams">) {
  // viewer() calls connection(): from here on this is request time, so the pick below is made
  // per request and never prerendered or shared between readers.
  const { actor, locale } = await viewer();
  const { after } = await searchParams;
  const entry = pickEntry(SHIORI_ENTRIES, typeof after === "string" ? after : undefined, Math.random);
  // Unreachable above the threshold; it narrows the type. Inside Suspense it could not set a 404 status.
  if (!entry) notFound();
  const view = shioriView(entry, locale);
  return (
    <Shell locale={locale} signedIn={actor.kind === "account"} admin={actor.kind === "account" && actor.role === "admin"} current="shiori">
      <h1 className="mb-6 text-center text-sm tracking-widest text-stone-600">{t(locale, "shioriTitle")}</h1>
      <figure className="mx-auto w-full max-w-sm rounded-2xl border border-stone-200 bg-white/70 px-6 pt-8 pb-6 shadow-sm">
        <blockquote lang={view.textLanguage} className="whitespace-pre-line text-lg leading-loose text-stone-800 [overflow-wrap:anywhere]">
          {view.text}
        </blockquote>
        <figcaption className="mt-6 text-right text-sm text-stone-600">
          <p>
            {view.author}
            <span className="mx-1">/</span>
            <cite className="not-italic">{view.work}</cite>
          </p>
          <p className="mt-1 text-xs text-stone-500">{view.era}</p>
        </figcaption>
        {view.translated ? (
          <details className="mt-5 border-t border-stone-200 pt-3 text-xs text-stone-600">
            <summary className="cursor-pointer">
              {t(locale, "shioriTranslatedFrom", { lang: t(locale, `languageName_${view.original.language}`) })}
              <span className="mx-1">·</span>
              {t(locale, "showOriginal")}
            </summary>
            <p lang={view.original.language} className="mt-3 whitespace-pre-line text-sm leading-relaxed text-stone-700">
              {view.original.text}
            </p>
          </details>
        ) : null}
      </figure>
      <div className="mt-8 flex justify-center">
        <Link href={`/shiori?after=${encodeURIComponent(view.id)}`} className="rounded-full bg-emerald-700 px-6 py-3 text-sm font-medium text-white">
          {t(locale, "shioriAnother")}
        </Link>
      </div>
    </Shell>
  );
}
