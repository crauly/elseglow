import type { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/server/db/client";
import { parseJsonBody } from "@/server/http/json";
import { requestActor } from "@/server/http/request-context";
import { errorResponse } from "@/server/http/responses";
import { requireAdmin } from "@/server/services/authorization";
import { deleteShioriBackground, setShioriBackgroundEnabled } from "@/server/services/shiori-backgrounds";

const toggleSchema = z.strictObject({ enabled: z.boolean() });
const done = () => new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });

/** Enables or disables one added background. Admins only. */
export async function PATCH(request: NextRequest, { params }: RouteContext<"/api/admin/shiori-backgrounds/[id]">): Promise<Response> {
  const actor = await requestActor(request);
  if (!actor.ok) return errorResponse(actor.error);
  // Before the body, so a caller who is not an admin always gets 401 or 403 (SB-06); the service checks again.
  const admin = requireAdmin(actor.value);
  if (!admin.ok) return errorResponse(admin.error);
  const body = await parseJsonBody(request, toggleSchema);
  if (!body.ok) return errorResponse(body.error);
  const result = await setShioriBackgroundEnabled(db(), actor.value, (await params).id, body.value.enabled);
  return result.ok ? done() : errorResponse(result.error);
}

/** Deletes one added background for good. The 5 built-in ones are not in the table. Admins only. */
export async function DELETE(request: NextRequest, { params }: RouteContext<"/api/admin/shiori-backgrounds/[id]">): Promise<Response> {
  const actor = await requestActor(request);
  if (!actor.ok) return errorResponse(actor.error);
  const result = await deleteShioriBackground(db(), actor.value, (await params).id);
  return result.ok ? done() : errorResponse(result.error);
}
