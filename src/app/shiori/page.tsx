import { notFound } from "next/navigation";
import { Suspense } from "react";
import { preload } from "react-dom";
import { db } from "@/server/db/client";
import { viewer } from "@/server/http/viewer";
import { shioriBackgroundCandidates } from "@/server/services/shiori-backgrounds";
import { t } from "@/shared/i18n/messages";
import { SHIORI_BACKING, pickBackground } from "@/shared/shiori/backgrounds";
import { SHIORI_ENTRIES, shioriAvailable } from "@/shared/shiori/entries";
import { languageName, pickEntry, shioriView } from "@/shared/shiori/pick";
import { RubyText } from "../_components/ruby-text";
import { BrandHeader, Shell } from "../_components/shell";
import { ShioriStage } from "./shiori-stage";

/**
 * 言の葉のしおり (ADR-003): one word from the past at random, no login. Words, author and work,
 * era, and whether the text is a translation; nothing else. The words are static data; the only
 * database read besides the session is the list of enabled added backgrounds (ADR-004 4.4).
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
  // Chosen separately from the word, from the built-in and the enabled added backgrounds (ADR-004 4.4).
  const background = pickBackground(await shioriBackgroundCandidates(db()), Math.random);
  // The image starts loading with the HTML, so it is usually ready by the time the words have faded in.
  if (background) preload(background.src, { as: "image" });
  const signedIn = actor.kind === "account";
  return (
    <Shell locale={locale} signedIn={signedIn} admin={actor.kind === "account" && actor.role === "admin"} current="shiori">
      {/* The negative bottom margin takes back the shell's bottom padding, so the background reaches the bottom edge. */}
      <section className={`relative -mx-4 flex flex-1 flex-col items-center px-4 pt-8 ${signedIn ? "-mb-24 pb-32" : "-mb-8 pb-16"}`}>
        {/* Keyed by the pick, so every new word and background mounts afresh and fades in. */}
        <ShioriStage
          key={`${view.id}:${background?.id ?? "none"}`}
          background={background}
          nextHref={`/shiori?after=${encodeURIComponent(view.id)}`}
          anotherLabel={t(locale, "shioriAnother")}
        >
          <h1 className={`relative mb-6 rounded-2xl px-5 py-2 text-center shadow-sm ${SHIORI_BACKING}`}>
            <span lang="en" className="block text-base tracking-widest text-stone-800">
              {t(locale, "shioriTitleEn")}
            </span>
            <span lang="ja" className="block text-xs tracking-widest text-stone-700">
              {t(locale, "shioriTitleJa")}
            </span>
          </h1>
          <figure className={`relative w-full max-w-sm rounded-2xl border border-white/60 px-6 pt-8 pb-6 shadow-sm ${SHIORI_BACKING}`}>
            <blockquote lang={view.textLanguage} className="whitespace-pre-line text-lg leading-loose text-stone-800 [overflow-wrap:anywhere]">
              <RubyText segments={view.text} />
            </blockquote>
            <figcaption className="mt-6 text-right text-sm text-stone-700">
              <p>
                <RubyText segments={view.author} />
                <span className="mx-1">/</span>
                <cite className="not-italic">
                  <RubyText segments={view.work} />
                </cite>
              </p>
              <p className="mt-1 text-xs text-stone-600">
                <RubyText segments={view.era} />
              </p>
            </figcaption>
            {view.translated ? (
              <details className="mt-5 border-t border-stone-300 pt-3 text-xs text-stone-700">
                <summary className="cursor-pointer">
                  {t(locale, "shioriTranslatedFrom", { lang: languageName(view.original.language, locale, { ja: t(locale, "languageName_ja"), en: t(locale, "languageName_en") }) })}
                  <span className="mx-1">·</span>
                  {t(locale, "showOriginal")}
                </summary>
                <p lang={view.original.language} dir={view.original.dir} className="mt-3 whitespace-pre-line text-sm leading-loose text-stone-700">
                  <RubyText segments={view.original.text} />
                </p>
              </details>
            ) : null}
          </figure>
        </ShioriStage>
      </section>
    </Shell>
  );
}
