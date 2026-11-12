import type { NextRequest } from "next/server";
import { db } from "@/server/db/client";
import { requestActor } from "@/server/http/request-context";
import { errorResponse } from "@/server/http/responses";
import { thanksInbox } from "@/server/services/interactions";

/** The signed-in author's received thank-yous, grouped per post, without senders (AC10). */
export async function GET(request: NextRequest): Promise<Response> {
  const actor = await requestActor(request);
  if (!actor.ok) return errorResponse(actor.error);
  const result = await thanksInbox(db(), actor.value);
  if (!result.ok) return errorResponse(result.error);
  return Response.json({ items: result.value }, { headers: { "Cache-Control": "no-store" } });
}
