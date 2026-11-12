import { Suspense } from "react";
import { db } from "@/server/db/client";
import { viewer } from "@/server/http/viewer";
import { getPostPointLimit } from "@/server/repositories/settings";
import { backgroundLabelKey, MESSAGES, t } from "@/shared/i18n/messages";
import { BACKGROUNDS } from "@/shared/posts/backgrounds";
import { BrandHeader, Shell } from "../_components/shell";
import { Composer } from "./composer";

/** Composer (AC03, AC04). The limit shown is the same setting the server enforces. */
export default function PostPage() {
  return (
    <Suspense fallback={<BrandHeader compact />}>
      <PostScreen />
    </Suspense>
  );
}

async function PostScreen() {
  const { actor, locale } = await viewer();
  if (actor.kind !== "account") {
    return (
      <Shell locale={locale} signedIn={false} current="post">
        <p className="mt-10 text-center text-sm text-stone-600">{t(locale, "postSignInRequired")}</p>
      </Shell>
    );
  }
  const limit = await getPostPointLimit(db());
  return (
    <Shell locale={locale} signedIn current="post">
      <h1 className="mb-4 text-center text-base font-medium">{t(locale, "postTitle")}</h1>
      <Composer
        locale={locale}
        limitPoints={limit}
        messages={MESSAGES[locale]}
        backgrounds={BACKGROUNDS.map(({ id, src, position }) => ({ id, label: t(locale, backgroundLabelKey(id)), src, position }))}
      />
    </Shell>
  );
}
