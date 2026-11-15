import type { NextRequest } from "next/server";
import { db } from "@/server/db/client";
import { imageResponse } from "@/server/http/binary";
import { requestActor } from "@/server/http/request-context";
import { errorResponse } from "@/server/http/responses";
import { previewShioriBackground } from "@/server/services/shiori-backgrounds";

/** Admin preview of an added background, also when it is disabled. */
export async function GET(request: NextRequest, { params }: RouteContext<"/api/admin/shiori-backgrounds/[id]/image">): Promise<Response> {
  const actor = await requestActor(request);
  if (!actor.ok) return errorResponse(actor.error);
  const result = await previewShioriBackground(db(), actor.value, (await params).id, request.headers.get("if-none-match"));
  return result.ok ? imageResponse(result.value) : errorResponse(result.error);
}
