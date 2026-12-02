import Link from "next/link";
import type { ReactNode } from "react";
import { t } from "@/shared/i18n/messages";
import type { Language } from "@/shared/posts/api";
import { BRAND } from "@/shared/brand";
import { shioriAvailable } from "@/shared/shiori/entries";
import { DocumentLanguage, LanguageSelector } from "./language-selector";
import { AmbientLight } from "./light-effects";

/** Brand hierarchy: Elseglow as the heading, ひと灯り smaller beneath, then the subtitle. */
export function BrandHeader({ compact = false }: { compact?: boolean }) {
  return (
    <header className="px-5 pt-6 pb-3 text-center">
      <p className="text-2xl font-semibold tracking-wide text-stone-800">{BRAND.name}</p>
      {/* The always-on light sits beside ひと灯り, outside the text flow, so nothing moves. */}
      <p className="text-sm text-stone-600">
        <span className="relative inline-block">
          <AmbientLight className="absolute top-1/2 -left-4 -translate-y-1/2" />
          {BRAND.japaneseName}
        </span>
      </p>
      {compact ? null : <p className="mt-1 text-xs text-stone-500">{BRAND.subtitle}</p>}
    </header>
  );
}

/**
 * Page frame. The bottom navigation exists only for a signed-in viewer: logged-out screens have
 * no tab bar and no floating post button (START HERE v2.0, UI Design Pack).
 */
type Screen = "feed" | "post" | "mine" | "admin" | "account" | "shiori" | "info";

export function Shell({
  locale,
  signedIn,
  admin = false,
  current,
  children,
}: {
  locale: Language;
  signedIn: boolean;
  /** Shows the moderation link. Display only: every admin page and API checks the DB role. */
  admin?: boolean;
  current: Screen;
  children: ReactNode;
}) {
  return (
    <div lang={locale} className="mx-auto flex min-h-dvh w-full max-w-md flex-col bg-[#fbf8f1] text-stone-800">
      <DocumentLanguage locale={locale} />
      <div className="flex items-center justify-between gap-2 px-4 pt-3">
        <LanguageSelector
          locale={locale}
          label={t(locale, "languageSelector")}
          names={{ ja: t(locale, "languageLabel_ja"), en: t(locale, "languageLabel_en") }}
        />
        <div className="flex items-center">
          {/* 言の葉のしおり (ADR-003 4.2): a quiet top-bar link for every viewer, shown once enough entries are approved.
              On the しおり screen the same place leads to 日々の灯り (the posts), since logged-out viewers have no bottom navigation (ADR-003 追記：導線の名称). */}
          {current === "shiori" ? (
            <Link href="/" className="whitespace-nowrap rounded-full px-2 py-1 text-xs text-stone-700 underline underline-offset-2">
              {t(locale, "navFeed")}
            </Link>
          ) : shioriAvailable() ? (
            <Link href="/shiori" className="whitespace-nowrap rounded-full px-2 py-1 text-xs text-stone-700 underline underline-offset-2">
              {t(locale, "navShiori")}
            </Link>
          ) : null}
          {/* Logged-out screens reach sign-in from the top (UI Design Pack); signed-in, the account page. */}
          <Link href="/account" aria-current={current === "account" ? "page" : undefined} className="whitespace-nowrap rounded-full px-2 py-1 text-xs text-emerald-800 underline underline-offset-2">
            {t(locale, signedIn ? "navAccount" : "navSignIn")}
          </Link>
        </div>
      </div>
      <BrandHeader compact={current !== "feed"} />
      <main className={`flex flex-1 flex-col px-4 ${signedIn ? "pb-[calc(5.5rem+env(safe-area-inset-bottom))]" : "pb-8"}`}>{children}</main>
      {signedIn ? <BottomNav locale={locale} current={current} admin={admin} /> : null}
    </div>
  );
}

function BottomNav({ locale, current, admin }: { locale: Language; current: Screen; admin: boolean }) {
  const items: { key: Screen; href: string; label: string }[] = [
    { key: "feed", href: "/", label: t(locale, "navFeed") },
    { key: "post", href: "/post", label: t(locale, "navPost") },
    { key: "mine", href: "/me", label: t(locale, "navMine") },
    ...(admin ? [{ key: "admin" as const, href: "/admin", label: t(locale, "navAdmin") }] : []),
  ];
  return (
    <nav aria-label="Elseglow" data-testid="bottom-nav" className="fixed bottom-0 left-1/2 z-10 w-full max-w-md -translate-x-1/2 border-t border-stone-200 bg-white/95 pb-[env(safe-area-inset-bottom)]">
      <ul className="flex">
        {items.map((item) => (
          <li key={item.key} className="min-w-0 flex-1">
            <Link
              href={item.href}
              aria-current={current === item.key ? "page" : undefined}
              className={`block px-1 py-3.5 text-center text-sm ${current === item.key ? "font-semibold text-emerald-800" : "text-stone-600"}`}
            >
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Where sign-in is needed: the reason and a direct way to sign in or start (UI Design Pack). */
export function SignInPrompt({ locale, message }: { locale: Language; message: string }) {
  return (
    <div className="mt-10 flex flex-col items-center gap-4 text-center text-sm text-stone-600">
      <p>{message}</p>
      <Link href="/account" className="rounded-full bg-emerald-700 px-5 py-2 font-medium text-white">
        {t(locale, "signInToContinue")}
      </Link>
    </div>
  );
}
