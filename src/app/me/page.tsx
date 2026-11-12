import { Suspense } from "react";
import { db } from "@/server/db/client";
import { viewer } from "@/server/http/viewer";
import { ruleLabels } from "@/server/moderation/labels";
import { ownPosts } from "@/server/services/posts";
import { MESSAGES, t } from "@/shared/i18n/messages";
import { BrandHeader, Shell } from "../_components/shell";
import { OwnPostList } from "./own-post-list";

/** The owner's history (AC09): body, time and status, with deletion. Only the owner sees it. */
export default function MinePage() {
  return (
    <Suspense fallback={<BrandHeader compact />}>
      <MineScreen />
    </Suspense>
  );
}

async function MineScreen() {
  const { actor, locale } = await viewer();
  const page = await ownPosts(db(), actor, null);
  if (!page.ok) {
    return (
      <Shell locale={locale} signedIn={false} current="mine">
        <p className="mt-10 text-center text-sm text-stone-600">{t(locale, "mineSignInRequired")}</p>
      </Shell>
    );
  }
  return (
    <Shell locale={locale} signedIn current="mine">
      <h1 className="mb-4 text-center text-base font-medium">{t(locale, "mineTitle")}</h1>
      <OwnPostList locale={locale} initial={page.value} messages={MESSAGES[locale]} ruleLabels={await ruleLabels(db(), locale)} />
    </Shell>
  );
}
