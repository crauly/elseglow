import type { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/server/db/client";
import { parseJsonBody } from "@/server/http/json";
import { requestActor } from "@/server/http/request-context";
import { errorResponse } from "@/server/http/responses";
import { sendThanks } from "@/server/services/interactions";
import { thanksRequestSchema } from "@/shared/interactions";

/** A fixed thank-you (AC10). 409 when the reader already reached the limit for this post. */
export async function POST(request: NextRequest, context: RouteContext<"/api/posts/[id]/thanks">): Promise<Response> {
  const actor = await requestActor(request);
  if (!actor.ok) return errorResponse(actor.error);
  const { id } = await context.params;
  if (!z.uuid().safeParse(id).success) return errorResponse({ code: "not_found" });
  const body = await parseJsonBody(request, thanksRequestSchema);
  if (!body.ok) return errorResponse(body.error);
  const result = await sendThanks(db(), actor.value, id, body.value.reaction);
  if (!result.ok) return errorResponse(result.error);
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}
