import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE_NAME } from "@/server/auth/session-token";
import { serverEnv } from "@/server/config/env";
import { db } from "@/server/db/client";
import { errorResponse } from "@/server/http/responses";
import { parseJsonBody } from "@/server/http/json";
import { requestActor } from "@/server/http/request-context";
import { verifyChallenge } from "@/server/services/auth";
import { verifyRequestSchema, type VerifyResponse } from "@/shared/auth/api";
import { decodePublicKey } from "@/shared/auth/keys";
import { fromBase64Url } from "@/shared/auth/encoding";

/**
 * Step 2: verifies the signature and, on success, starts the session. The token is set only as
 * an HttpOnly cookie and never appears in the response body (TD v0.3 §4).
 */
export async function POST(request: NextRequest): Promise<Response> {
  const context = await requestActor(request);
  if (!context.ok) return errorResponse(context.error);

  const body = await parseJsonBody(request, verifyRequestSchema);
  if (!body.ok) return errorResponse(body.error);
  const publicKey = decodePublicKey(body.value.publicKey);
  const signature = fromBase64Url(body.value.signature);
  if (!publicKey || !signature) return errorResponse({ code: "validation_failed" });

  const verified = await verifyChallenge(
    db(),
    { challengeId: body.value.challengeId, nonce: body.value.nonce, publicKey, signature },
    serverEnv().APP_ORIGIN,
  );
  if (!verified.ok) return errorResponse(verified.error);

  const response = NextResponse.json({ purpose: verified.value.purpose } satisfies VerifyResponse, {
    headers: { "Cache-Control": "no-store" },
  });
  response.cookies.set({
    name: SESSION_COOKIE_NAME,
    value: verified.value.sessionToken,
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: verified.value.maxAgeSeconds,
  });
  return response;
}
