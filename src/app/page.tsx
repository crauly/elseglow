import Link from "next/link";
import { Suspense } from "react";
import { db } from "@/server/db/client";
import { viewer } from "@/server/http/viewer";
import { publicFeed, publicPostById } from "@/server/services/posts";
import { MESSAGES, t } from "@/shared/i18n/messages";
import { postIdFromReadPath } from "@/shared/navigation/return-path";
import { mixedFeed } from "@/shared/posts/samples";
import { FeedViewer } from "./_components/feed-viewer";
import { BrandHeader, Shell } from "./_components/shell";

/** Public random feed (AC01, AC02). No login needed; no author, time or counts are shown. */
export default function Home(props: PageProps<"/">) {
  return (
    <Suspense fallback={<BrandHeader />}>
      <FeedScreen searchParams={props.searchParams} />
    </Suspense>
  );
}

async function FeedScreen({ searchParams }: { searchParams: PageProps<"/">["searchParams"] }) {
  const { actor, locale } = await viewer();
  const batch = mixedFeed(await publicFeed(db()), Math.random);
  // A reader returning from sign-in lands on the post they were reading. A post that is gone (deleted,
  // unpublished) is not shown: the feed starts as usual and says so.
  const readId = postIdFromReadPath(`/?read=${(await searchParams).read ?? ""}`);
  const wanted = readId ? await publicPostById(db(), readId) : undefined;
  const items = wanted ? [wanted, ...batch.filter((item) => item.id !== wanted.id)] : batch;
  return (
    <Shell locale={locale} signedIn={actor.kind === "account"} admin={actor.kind === "account" && actor.role === "admin"} current="feed">
      <h1 className="sr-only">{t(locale, "feedTitle")}</h1>
      <p className="mb-3 flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs">
        <Link href="/guide" className="text-emerald-800 underline underline-offset-2">
          {t(locale, "linkGuide")}
        </Link>
        <Link href="/rules" className="text-emerald-800 underline underline-offset-2">
          {t(locale, "linkRules")}
        </Link>
      </p>
      <FeedViewer initial={items} postGone={Boolean(readId && !wanted)} locale={locale} messages={MESSAGES[locale]} signedIn={actor.kind === "account"} />
    </Shell>
  );
}
