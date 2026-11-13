import type { NextRequest } from "next/server";
import { db } from "@/server/db/client";
import { requestActor } from "@/server/http/request-context";
import { errorResponse } from "@/server/http/responses";
import { adminQueue } from "@/server/services/admin";

/** Moderator queue: held posts (AI holds and appeals) and open reports. Admins only. */
export async function GET(request: NextRequest): Promise<Response> {
  const actor = await requestActor(request);
  if (!actor.ok) return errorResponse(actor.error);
  const result = await adminQueue(db(), actor.value);
  if (!result.ok) return errorResponse(result.error);
  return Response.json(result.value, { headers: { "Cache-Control": "no-store" } });
}
