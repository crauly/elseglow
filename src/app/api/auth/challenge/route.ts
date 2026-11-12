import type { NextRequest } from "next/server";
import { db } from "@/server/db/client";
import { errorResponse } from "@/server/http/responses";
import { parseJsonBody } from "@/server/http/json";
import { requestActor } from "@/server/http/request-context";
import { issueChallenge } from "@/server/services/auth";
import { challengeRequestSchema, type ChallengeResponse } from "@/shared/auth/api";
import { decodePublicKey } from "@/shared/auth/keys";

/** Step 1 of sign-up and sign-in. Public, but it passes the shared Origin check. */
export async function POST(request: NextRequest): Promise<Response> {
  const context = await requestActor(request);
  if (!context.ok) return errorResponse(context.error);

  const body = await parseJsonBody(request, challengeRequestSchema);
  if (!body.ok) return errorResponse(body.error);
  const publicKey = decodePublicKey(body.value.publicKey);
  if (!publicKey) return errorResponse({ code: "validation_failed" });

  const issued = await issueChallenge(db(), { purpose: body.value.purpose, publicKey });
  if (!issued.ok) return errorResponse(issued.error);
  const response: ChallengeResponse = issued.value;
  return Response.json(response, { headers: { "Cache-Control": "no-store" } });
}
