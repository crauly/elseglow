import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE_NAME } from "@/server/auth/session-token";
import { db } from "@/server/db/client";
import { errorResponse } from "@/server/http/responses";
import { requestActor } from "@/server/http/request-context";
import { revokeSession } from "@/server/repositories/sessions";

/** Revokes the current session in the database and clears the cookie. Idempotent. */
export async function POST(request: NextRequest): Promise<Response> {
  const context = await requestActor(request);
  if (!context.ok) return errorResponse(context.error);

  if (context.value.kind === "account") {
    await revokeSession(db(), context.value.sessionId);
  }
  const response = new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  response.cookies.set({
    name: SESSION_COOKIE_NAME,
    value: "",
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return response;
}
