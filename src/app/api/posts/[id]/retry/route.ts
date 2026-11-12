import type { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/server/db/client";
import { providerFromEnv } from "@/server/moderation/provider";
import { requestActor } from "@/server/http/request-context";
import { errorResponse } from "@/server/http/responses";
import { retryReview } from "@/server/services/review";

/** Owner retry of a review that did not finish (TD v0.5 §2). */
export async function POST(request: NextRequest, context: RouteContext<"/api/posts/[id]/retry">): Promise<Response> {
  const actor = await requestActor(request);
  if (!actor.ok) return errorResponse(actor.error);
  const { id } = await context.params;
  if (!z.uuid().safeParse(id).success) return errorResponse({ code: "not_found" });
  const result = await retryReview(db(), actor.value, id, { provider: providerFromEnv() });
  if (!result.ok) return errorResponse(result.error);
  return Response.json({ post: result.value }, { headers: { "Cache-Control": "no-store" } });
}
