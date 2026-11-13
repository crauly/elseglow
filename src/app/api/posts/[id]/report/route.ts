import type { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/server/db/client";
import { parseJsonBody } from "@/server/http/json";
import { requestActor } from "@/server/http/request-context";
import { errorResponse } from "@/server/http/responses";
import { reportPost } from "@/server/services/interactions";
import { reportRequestSchema } from "@/shared/interactions";

/** A report with a fixed reason (AC11). It is only received; a moderator decides. */
export async function POST(request: NextRequest, context: RouteContext<"/api/posts/[id]/report">): Promise<Response> {
  const actor = await requestActor(request);
  if (!actor.ok) return errorResponse(actor.error);
  const { id } = await context.params;
  if (!z.uuid().safeParse(id).success) return errorResponse({ code: "not_found" });
  const body = await parseJsonBody(request, reportRequestSchema);
  if (!body.ok) return errorResponse(body.error);
  const result = await reportPost(db(), actor.value, id, body.value.reason);
  if (!result.ok) return errorResponse(result.error);
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}
