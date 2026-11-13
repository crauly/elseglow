import type { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/server/db/client";
import { errorResponse } from "@/server/http/responses";
import { displayedPost } from "@/server/services/translation";
import { translationQuerySchema } from "@/shared/translation";

/**
 * A published post in the requested language (ja or en), or its original with its language when
 * no translation is available. Public like the feed; anything not published is 404.
 */
export async function GET(request: NextRequest, context: RouteContext<"/api/posts/[id]/translation">): Promise<Response> {
  const { id } = await context.params;
  if (!z.uuid().safeParse(id).success) return errorResponse({ code: "not_found" });
  const query = translationQuerySchema.safeParse(Object.fromEntries(request.nextUrl.searchParams));
  if (!query.success) return errorResponse({ code: "validation_failed" });
  const result = await displayedPost(db(), id, query.data.to);
  if (!result.ok) return errorResponse(result.error);
  // Not cached: a post may be unpublished or deleted at any time.
  return Response.json(result.value, { headers: { "Cache-Control": "no-store" } });
}
