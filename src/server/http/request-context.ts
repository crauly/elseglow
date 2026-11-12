import "server-only";
import { cookies, headers } from "next/headers";
import type { NextRequest } from "next/server";
import { SESSION_COOKIE_NAME } from "@/server/auth/session-token";
import { serverEnv } from "@/server/config/env";
import { db } from "@/server/db/client";
import type { AppError } from "@/server/errors";
import { checkOrigin } from "@/server/http/origin";
import { resolveActor, type Actor } from "@/server/services/authorization";
import type { Result } from "@/shared/result";

/**
 * Entry point for every Route Handler: verifies the Origin of unsafe methods,
 * then resolves the actor from the session cookie through the authorization service.
 * Handlers must not read the session cookie or the database on their own.
 */
export async function requestActor(request: NextRequest): Promise<Result<Actor, AppError>> {
  const origin = checkOrigin(request.method, request.headers.get("origin"), serverEnv().APP_ORIGIN);
  if (!origin.ok) {
    return origin;
  }
  const actor = await resolveActor(db(), request.cookies.get(SESSION_COOKIE_NAME)?.value);
  return { ok: true, value: actor };
}

/**
 * Entry point for every Server Action. Applies the same Origin check as Route Handlers
 * (Server Actions are always POST); Next.js's own host-based check is not relied on.
 */
export async function actionActor(): Promise<Result<Actor, AppError>> {
  const headerStore = await headers();
  const origin = checkOrigin("POST", headerStore.get("origin"), serverEnv().APP_ORIGIN);
  if (!origin.ok) {
    return origin;
  }
  const cookieStore = await cookies();
  const actor = await resolveActor(db(), cookieStore.get(SESSION_COOKIE_NAME)?.value);
  return { ok: true, value: actor };
}
