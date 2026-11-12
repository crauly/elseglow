import type { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/server/db/client";
import { requestActor } from "@/server/http/request-context";
import { errorResponse } from "@/server/http/responses";
import { deletePost } from "@/server/services/posts";

/** Owner deletion (AC09). Someone else's post, or an unknown id, answers 404. */
export async function DELETE(request: NextRequest, context: RouteContext<"/api/posts/[id]">): Promise<Response> {
  const actor = await requestActor(request);
  if (!actor.ok) return errorResponse(actor.error);
  const { id } = await context.params;
  if (!z.uuid().safeParse(id).success) return errorResponse({ code: "not_found" });

  const result = await deletePost(db(), actor.value, id);
  if (!result.ok) return errorResponse(result.error);
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}
