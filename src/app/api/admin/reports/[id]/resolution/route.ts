import type { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/server/db/client";
import { parseJsonBody } from "@/server/http/json";
import { requestActor } from "@/server/http/request-context";
import { errorResponse } from "@/server/http/responses";
import { requireAdmin } from "@/server/services/authorization";
import { resolveReport } from "@/server/services/admin";
import { reportResolutionRequestSchema } from "@/shared/interactions";

/** Resolves a report: keep the post or unpublish it. 409 when it was already resolved. */
export async function POST(request: NextRequest, context: RouteContext<"/api/admin/reports/[id]/resolution">): Promise<Response> {
  const actor = await requestActor(request);
  if (!actor.ok) return errorResponse(actor.error);
  // Early refusal before the id or body is read, so a caller who is not an admin always gets 401 or 403; the service remains the authority.
  const admin = requireAdmin(actor.value);
  if (!admin.ok) return errorResponse(admin.error);
  const { id } = await context.params;
  if (!z.uuid().safeParse(id).success) return errorResponse({ code: "not_found" });
  const body = await parseJsonBody(request, reportResolutionRequestSchema);
  if (!body.ok) return errorResponse(body.error);
  const result = await resolveReport(db(), actor.value, id, body.value.resolution);
  if (!result.ok) return errorResponse(result.error);
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}
