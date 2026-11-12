import "server-only";
import { cookies, headers } from "next/headers";
import { connection } from "next/server";
import { SESSION_COOKIE_NAME } from "@/server/auth/session-token";
import { db } from "@/server/db/client";
import { resolveActor, type Actor } from "@/server/services/authorization";
import { resolveLocale } from "@/shared/i18n/messages";
import type { Language } from "@/shared/posts/api";

export const LOCALE_COOKIE_NAME = "elseglow_lang";

/**
 * Who is looking at a page, for rendering only. Pages never change state, so no Origin check;
 * every state change goes through a Route Handler and `requestActor`. Must be called inside a
 * <Suspense> boundary (it reads the request).
 */
export async function viewer(): Promise<{ actor: Actor; locale: Language }> {
  // Request time from here on: the session check compares expiry with the current time.
  await connection();
  const cookieStore = await cookies();
  const headerStore = await headers();
  return {
    actor: await resolveActor(db(), cookieStore.get(SESSION_COOKIE_NAME)?.value),
    locale: resolveLocale(cookieStore.get(LOCALE_COOKIE_NAME)?.value, headerStore.get("accept-language")),
  };
}
