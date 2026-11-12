import type { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/server/db/client";
import { requestActor } from "@/server/http/request-context";
import { errorResponse } from "@/server/http/responses";
import { appealPost } from "@/server/services/review";

/** Owner appeal of a rejection: the post waits for a moderator (AC07, TD v0.4 §3). */
export async function POST(request: NextRequest, context: RouteContext<"/api/posts/[id]/appeal">): Promise<Response> {
  const actor = await requestActor(request);
  if (!actor.ok) return errorResponse(actor.error);
  const { id } = await context.params;
  if (!z.uuid().safeParse(id).success) return errorResponse({ code: "not_found" });
  const result = await appealPost(db(), actor.value, id);
  if (!result.ok) return errorResponse(result.error);
  return Response.json({ post: result.value }, { headers: { "Cache-Control": "no-store" } });
}
