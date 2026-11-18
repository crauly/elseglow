import { Suspense } from "react";
import { db } from "@/server/db/client";
import { viewer } from "@/server/http/viewer";
import { publicFeed } from "@/server/services/posts";
import { MESSAGES, t } from "@/shared/i18n/messages";
import { shuffledSamples } from "@/shared/posts/samples";
import { FeedViewer } from "./_components/feed-viewer";
import { BrandHeader, Shell } from "./_components/shell";

/** Public random feed (AC01, AC02). No login needed; no author, time or counts are shown. */
export default function Home() {
  return (
    <Suspense fallback={<BrandHeader />}>
      <FeedScreen />
    </Suspense>
  );
}

async function FeedScreen() {
  const { actor, locale } = await viewer();
  const items = await publicFeed(db());
  return (
    <Shell locale={locale} signedIn={actor.kind === "account"} admin={actor.kind === "account" && actor.role === "admin"} current="feed">
      <h1 className="sr-only">{t(locale, "feedTitle")}</h1>
      <FeedViewer initial={items} samples={items.length ? [] : shuffledSamples(Math.random)} locale={locale} messages={MESSAGES[locale]} signedIn={actor.kind === "account"} />
    </Shell>
  );
}
