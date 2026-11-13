import { Suspense } from "react";
import { db } from "@/server/db/client";
import { viewer } from "@/server/http/viewer";
import { publicKeyOf } from "@/server/repositories/accounts";
import { toBase64Url } from "@/shared/auth/encoding";
import { publicKeyFingerprint } from "@/shared/auth/keys";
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
  // The signed-in account's key fingerprint (the owner's own data): the panel offers a backup
  // only when the key kept on this device belongs to this account.
  const publicKey = signedIn ? await publicKeyOf(db(), actor.accountId) : undefined;
  const sessionFingerprint = publicKey ? toBase64Url(publicKeyFingerprint(publicKey)) : null;
  return (
    <Shell locale={locale} signedIn={signedIn} admin={signedIn && actor.role === "admin"} current="account">
      <h1 className="mb-4 text-center text-base font-medium">{t(locale, "accountTitle")}</h1>
      <AccountPanel signedIn={signedIn} sessionFingerprint={sessionFingerprint} messages={MESSAGES[locale]} />
    </Shell>
  );
}
