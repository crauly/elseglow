import { Suspense } from "react";
import { db } from "@/server/db/client";
import { viewer } from "@/server/http/viewer";
import { ruleLabels } from "@/server/moderation/labels";
import { thanksInbox } from "@/server/services/interactions";
import { ownPosts } from "@/server/services/posts";
import { MESSAGES, t } from "@/shared/i18n/messages";
import type { InboxItem } from "@/shared/interactions";
import type { Language } from "@/shared/posts/api";
import { BrandHeader, Shell } from "../_components/shell";
import { OwnPostList } from "./own-post-list";

/**
 * The owner's history (AC09): body, time and status, with deletion, and the thank-yous that
 * reached the owner's posts, batched and without senders or counts (AC10). Only the owner sees it.
 */
export default function MinePage() {
  return (
    <Suspense fallback={<BrandHeader compact />}>
      <MineScreen />
    </Suspense>
  );
}

async function MineScreen() {
  const { actor, locale } = await viewer();
  const sql = db();
  const [page, inbox] = await Promise.all([ownPosts(sql, actor, null), thanksInbox(sql, actor)]);
  if (!page.ok || !inbox.ok || actor.kind !== "account") {
    return (
      <Shell locale={locale} signedIn={false} current="mine">
        <p className="mt-10 text-center text-sm text-stone-600">{t(locale, "mineSignInRequired")}</p>
      </Shell>
    );
  }
  return (
    <Shell locale={locale} signedIn admin={actor.role === "admin"} current="mine">
      <h1 className="mb-4 text-center text-base font-medium">{t(locale, "mineTitle")}</h1>
      <Inbox locale={locale} items={inbox.value} />
      <OwnPostList locale={locale} initial={page.value} messages={MESSAGES[locale]} ruleLabels={await ruleLabels(sql, locale)} />
    </Shell>
  );
}

function Inbox({ locale, items }: { locale: Language; items: InboxItem[] }) {
  return (
    <section aria-labelledby="inbox-title" className="mb-8 rounded-2xl bg-white/80 p-4">
      <h2 id="inbox-title" className="mb-2 text-sm font-medium">
        {t(locale, "inboxTitle")}
      </h2>
      {items.length ? (
        <ul className="flex flex-col gap-3">
          {items.map((item) => (
            <li key={item.postId} className="text-sm">
              <p className="line-clamp-2 text-stone-600">
                {item.body}
              </p>
              <p className="mt-1 text-emerald-900">{item.reactions.map((code) => t(locale, `reaction_${code}`)).join(" ・ ")}</p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-stone-600">{t(locale, "inboxEmpty")}</p>
      )}
    </section>
  );
}
