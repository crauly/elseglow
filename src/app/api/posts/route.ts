import type { NextRequest } from "next/server";
import { db } from "@/server/db/client";
import { parseJsonBody } from "@/server/http/json";
import { requestActor } from "@/server/http/request-context";
import { errorResponse } from "@/server/http/responses";
import { createPost } from "@/server/services/posts";
import { createPostRequestSchema } from "@/shared/posts/api";

/** Create a post (login required). 201 when created, 200 when a retry returned the existing one. */
export async function POST(request: NextRequest): Promise<Response> {
  const context = await requestActor(request);
  if (!context.ok) return errorResponse(context.error);
  const body = await parseJsonBody(request, createPostRequestSchema);
  if (!body.ok) return errorResponse(body.error);

  const result = await createPost(db(), context.value, body.value);
  if (!result.ok) return errorResponse(result.error);
  return Response.json(
    { post: result.value.post },
    { status: result.value.created ? 201 : 200, headers: { "Cache-Control": "no-store" } },
  );
}
