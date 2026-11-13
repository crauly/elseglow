import { Suspense } from "react";
import { viewer } from "@/server/http/viewer";
import { MESSAGES, t } from "@/shared/i18n/messages";
import { BrandHeader, Shell } from "../_components/shell";
import { AccountPanel } from "./account-panel";

/** Start, sign in, restore from a backup, save the backup, sign out (TD v0.3, AC03). */
export default function AccountPage() {
  return (
    <Suspense fallback={<BrandHeader compact />}>
      <AccountScreen />
    </Suspense>
  );
}

async function AccountScreen() {
  const { actor, locale } = await viewer();
  const signedIn = actor.kind === "account";
  return (
    <Shell locale={locale} signedIn={signedIn} admin={signedIn && actor.role === "admin"} current="account">
      <h1 className="mb-4 text-center text-base font-medium">{t(locale, "accountTitle")}</h1>
      <AccountPanel signedIn={signedIn} messages={MESSAGES[locale]} />
    </Shell>
  );
}
