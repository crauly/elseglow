import type { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/server/db/client";
import { parseJsonBody } from "@/server/http/json";
import { requestActor } from "@/server/http/request-context";
import { errorResponse } from "@/server/http/responses";
import { providerFromEnv } from "@/server/moderation/provider";
import { revisePost } from "@/server/services/review";
import { revisePostRequestSchema } from "@/shared/posts/api";

/** Owner revision of a rejected draft, reviewed again (AC07). */
export async function POST(request: NextRequest, context: RouteContext<"/api/posts/[id]/revise">): Promise<Response> {
  const actor = await requestActor(request);
  if (!actor.ok) return errorResponse(actor.error);
  const { id } = await context.params;
  if (!z.uuid().safeParse(id).success) return errorResponse({ code: "not_found" });
  const body = await parseJsonBody(request, revisePostRequestSchema);
  if (!body.ok) return errorResponse(body.error);
  const result = await revisePost(db(), actor.value, id, body.value, { provider: providerFromEnv() });
  if (!result.ok) return errorResponse(result.error);
  return Response.json({ post: result.value }, { headers: { "Cache-Control": "no-store" } });
}
