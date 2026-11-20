import type { NextRequest } from "next/server";
import { db } from "@/server/db/client";
import { parseJsonBody } from "@/server/http/json";
import { requestActor } from "@/server/http/request-context";
import { errorResponse } from "@/server/http/responses";
import { requireAdmin } from "@/server/services/authorization";
import { getSettings, updateSettings } from "@/server/services/admin";
import { settingsSchema } from "@/shared/interactions";

/** Point limit and thank-you limit. Admins only. */
export async function GET(request: NextRequest): Promise<Response> {
  const actor = await requestActor(request);
  if (!actor.ok) return errorResponse(actor.error);
  const result = await getSettings(db(), actor.value);
  if (!result.ok) return errorResponse(result.error);
  return Response.json(result.value, { headers: { "Cache-Control": "no-store" } });
}

export async function PUT(request: NextRequest): Promise<Response> {
  const actor = await requestActor(request);
  if (!actor.ok) return errorResponse(actor.error);
  // Early refusal before the id or body is read, so a caller who is not an admin always gets 401 or 403; the service remains the authority.
  const admin = requireAdmin(actor.value);
  if (!admin.ok) return errorResponse(admin.error);
  const body = await parseJsonBody(request, settingsSchema);
  if (!body.ok) return errorResponse(body.error);
  const result = await updateSettings(db(), actor.value, body.value);
  if (!result.ok) return errorResponse(result.error);
  return Response.json(result.value, { headers: { "Cache-Control": "no-store" } });
}
