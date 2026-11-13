"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { LOCALE_COOKIE_NAME } from "@/shared/i18n/messages";
import { LANGUAGES, type Language } from "@/shared/posts/api";

/** Stores the UI language for a year. A plain preference, not an identity or a secret. */
function rememberLanguage(language: Language): void {
  const secure = location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${LOCALE_COOKIE_NAME}=${language}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
}

/**
 * ja/en only (START HERE v2.0): no other language is offered. The choice is a plain preference
 * cookie read by the server on the next render; it carries no identity.
 */
export function LanguageSelector({ locale, label, names }: { locale: Language; label: string; names: Record<Language, string> }) {
  const router = useRouter();
  function choose(next: Language) {
    if (next === locale) return;
    rememberLanguage(next);
    router.refresh();
  }
  return (
    <div role="group" aria-label={label} className="flex gap-1 text-xs">
      {LANGUAGES.map((language) => (
        <button
          key={language}
          type="button"
          lang={language}
          aria-pressed={language === locale}
          onClick={() => choose(language)}
          className={`rounded-full px-2.5 py-1 ${language === locale ? "bg-stone-800 text-white" : "border border-stone-300 text-stone-700"}`}
        >
          {names[language]}
        </button>
      ))}
    </div>
  );
}

/** Keeps the document language equal to the UI language for screen readers and hyphenation. */
export function DocumentLanguage({ locale }: { locale: Language }) {
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
  return null;
}
