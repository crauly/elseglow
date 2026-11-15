import { Suspense } from "react";
import { db } from "@/server/db/client";
import { viewer } from "@/server/http/viewer";
import { adminQueue, getSettings, ruleCatalog } from "@/server/services/admin";
import { requireAdmin } from "@/server/services/authorization";
import { listShioriBackgrounds } from "@/server/services/shiori-backgrounds";
import { MESSAGES, t } from "@/shared/i18n/messages";
import { builtInBackgrounds } from "@/shared/shiori/backgrounds";
import { SHIORI_ENTRIES } from "@/shared/shiori/entries";
import { shioriView } from "@/shared/shiori/pick";
import { withoutRuby } from "@/shared/shiori/ruby";
import { BrandHeader, Shell, SignInPrompt } from "../_components/shell";
import { AdminConsole, type RuleOption } from "./admin-console";
import { ShioriBackgroundsPanel, type PreviewSample } from "./shiori-backgrounds-panel";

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
  const [queue, settings, catalog, backgrounds] = await Promise.all([
    adminQueue(sql, actor),
    getSettings(sql, actor),
    ruleCatalog(sql, actor),
    listShioriBackgrounds(sql, actor),
  ]);
  if (!queue.ok || !settings.ok || !catalog.ok || !backgrounds.ok) {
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
      <div className="mt-8">
        <ShioriBackgroundsPanel
          messages={MESSAGES[locale]}
          items={backgrounds.value.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() }))}
          builtIn={builtInBackgrounds()}
          sample={previewSample(locale)}
        />
      </div>
    </Shell>
  );
}

/** A word from the approved list, shown over a background in the admin preview (ADR-004 5.1). */
function previewSample(locale: "ja" | "en"): PreviewSample {
  const [entry] = SHIORI_ENTRIES;
  if (!entry) return { text: withoutRuby(t(locale, "shioriTitleJa")), language: "ja", author: [], work: [] };
  const view = shioriView(entry, locale);
  return { text: view.text, language: view.textLanguage, author: view.author, work: view.work };
}
