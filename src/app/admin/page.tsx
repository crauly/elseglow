import { Suspense } from "react";
import { db } from "@/server/db/client";
import { viewer } from "@/server/http/viewer";
import { adminQueue, getSettings, ruleCatalog } from "@/server/services/admin";
import { requireAdmin } from "@/server/services/authorization";
import { MESSAGES, t } from "@/shared/i18n/messages";
import { BrandHeader, Shell, SignInPrompt } from "../_components/shell";
import { AdminConsole, type RuleOption } from "./admin-console";

/**
 * Moderator screen (TD v0.4 §2, TD v0.5 §1 7): held posts and appeals, open reports, settings and
 * rule versions. The page checks the DB role on this request; every action goes through the admin
 * Route Handlers, which check it again. Hiding the link is never the protection.
 */
export default function AdminPage() {
  return (
    <Suspense fallback={<BrandHeader compact />}>
      <AdminScreen />
    </Suspense>
  );
}

async function AdminScreen() {
  const { actor, locale } = await viewer();
  const admin = requireAdmin(actor);
  if (!admin.ok) {
    const signedIn = actor.kind === "account";
    return (
      <Shell locale={locale} signedIn={signedIn} current="admin">
        {signedIn ? (
          <p className="mt-10 text-center text-sm text-stone-600">{t(locale, "adminForbidden")}</p>
        ) : (
          <SignInPrompt locale={locale} message={t(locale, "adminSignInRequired")} />
        )}
      </Shell>
    );
  }
  const sql = db();
  const [queue, settings, catalog] = await Promise.all([adminQueue(sql, actor), getSettings(sql, actor), ruleCatalog(sql, actor)]);
  if (!queue.ok || !settings.ok || !catalog.ok) {
    return (
      <Shell locale={locale} signedIn admin current="admin">
        <p className="mt-10 text-center text-sm text-stone-600">{t(locale, "adminForbidden")}</p>
      </Shell>
    );
  }
  const rulesByVersion: Record<number, RuleOption[]> = Object.fromEntries(
    Object.entries(catalog.value.rulesByVersion).map(([version, rules]) => [version, rules.map((rule) => ({ id: rule.id, label: rule[locale] }))]),
  );
  return (
    <Shell locale={locale} signedIn admin current="admin">
      <h1 className="mb-4 text-center text-base font-medium">{t(locale, "adminTitle")}</h1>
      <AdminConsole
        messages={MESSAGES[locale]}
        queue={queue.value}
        settings={settings.value}
        rulesByVersion={rulesByVersion}
        activeRules={{
          version: catalog.value.active.version,
          policy: JSON.stringify(catalog.value.active.policy, null, 2),
          examples: JSON.stringify(catalog.value.active.examples, null, 2),
        }}
      />
    </Shell>
  );
}
