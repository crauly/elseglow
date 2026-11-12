import type { NextRequest } from "next/server";
import { db } from "@/server/db/client";
import { requestActor } from "@/server/http/request-context";
import { errorResponse } from "@/server/http/responses";
import { publicFeed } from "@/server/services/posts";

/** Public random feed (no login). Never cached: deleted or unpublished posts must vanish at once. */
export async function GET(request: NextRequest): Promise<Response> {
  const context = await requestActor(request);
  if (!context.ok) return errorResponse(context.error);
  return Response.json({ items: await publicFeed(db()) }, { headers: { "Cache-Control": "no-store" } });
}
