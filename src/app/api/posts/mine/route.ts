import type { NextRequest } from "next/server";
import { db } from "@/server/db/client";
import { requestActor } from "@/server/http/request-context";
import { errorResponse } from "@/server/http/responses";
import { ownPosts } from "@/server/services/posts";

/** The signed-in owner's history (AC09). `?cursor=` continues from the previous page. */
export async function GET(request: NextRequest): Promise<Response> {
  const context = await requestActor(request);
  if (!context.ok) return errorResponse(context.error);
  const cursor = request.nextUrl.searchParams.get("cursor");
  const result = await ownPosts(db(), context.value, cursor);
  if (!result.ok) return errorResponse(result.error);
  return Response.json(result.value, { headers: { "Cache-Control": "no-store" } });
}
