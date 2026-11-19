import type { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/server/db/client";
import { parseJsonBody } from "@/server/http/json";
import { requestActor } from "@/server/http/request-context";
import { errorResponse } from "@/server/http/responses";
import { requireAdmin } from "@/server/services/authorization";
import { addRuleVersion } from "@/server/services/admin";

const rulesRequestSchema = z.strictObject({ policy: z.unknown(), examples: z.unknown() });

/** Adds a moderation rule version and activates it. Admins only. */
export async function POST(request: NextRequest): Promise<Response> {
  const actor = await requestActor(request);
  if (!actor.ok) return errorResponse(actor.error);
  // Early refusal before the id or body is read, so a caller who is not an admin always gets 401 or 403; the service remains the authority.
  const admin = requireAdmin(actor.value);
  if (!admin.ok) return errorResponse(admin.error);
  const body = await parseJsonBody(request, rulesRequestSchema, 64 * 1024);
  if (!body.ok) return errorResponse(body.error);
  const result = await addRuleVersion(db(), actor.value, { policy: body.value.policy, examples: body.value.examples });
  if (!result.ok) return errorResponse(result.error);
  return Response.json(result.value, { status: 201, headers: { "Cache-Control": "no-store" } });
}
