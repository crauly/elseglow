import Link from "next/link";
import { Suspense } from "react";
import { z } from "zod";
import { db } from "@/server/db/client";
import { viewer } from "@/server/http/viewer";
import { ruleLabels } from "@/server/moderation/labels";
import { getOwnPost } from "@/server/repositories/posts";
import { getPostPointLimit } from "@/server/repositories/settings";
import { withLatestReview } from "@/server/services/review";
import { backgroundLabelKey, MESSAGES, t } from "@/shared/i18n/messages";
import { BACKGROUNDS } from "@/shared/posts/backgrounds";
import { BrandHeader, Shell, SignInPrompt } from "../_components/shell";
import { Composer } from "./composer";

/** Composer (AC03, AC04, AC07). `?revise=<id>` opens one of the owner's rejected posts for rewriting. */
export default function PostPage({ searchParams }: PageProps<"/post">) {
  return (
    <Suspense fallback={<BrandHeader compact />}>
      <PostScreen searchParams={searchParams} />
    </Suspense>
  );
}

async function PostScreen({ searchParams }: { searchParams: PageProps<"/post">["searchParams"] }) {
  const { actor, locale } = await viewer();
  if (actor.kind !== "account") {
    return (
      <Shell locale={locale} signedIn={false} current="post">
        <SignInPrompt locale={locale} message={t(locale, "postSignInRequired")} />
      </Shell>
    );
  }
  const sql = db();
  const reviseId = z.uuid().safeParse((await searchParams).revise);
  const own = reviseId.success ? await getOwnPost(sql, actor.accountId, reviseId.data) : undefined;
  const [revising] = own?.status === "rejected" ? await withLatestReview(sql, [own]) : [];
  const [limit, labels] = await Promise.all([getPostPointLimit(sql), ruleLabels(sql, locale)]);
  return (
    <Shell locale={locale} signedIn admin={actor.role === "admin"} current="post">
      <h1 className="mb-1 text-center text-base font-medium">{t(locale, "postTitle")}</h1>
      <p className="mb-4 text-center text-xs">
        <Link href="/rules" className="text-emerald-800 underline underline-offset-2">
          {t(locale, "linkRules")}
        </Link>
      </p>
      <Composer
        locale={locale}
        limitPoints={limit}
        messages={MESSAGES[locale]}
        ruleLabels={labels}
        revising={revising ?? null}
        backgrounds={BACKGROUNDS.map(({ id, src, position }) => ({ id, label: t(locale, backgroundLabelKey(id)), src, position }))}
      />
    </Shell>
  );
}
