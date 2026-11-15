import type { NextRequest } from "next/server";
import { db } from "@/server/db/client";
import { readBinaryBody } from "@/server/http/binary";
import { requestActor } from "@/server/http/request-context";
import { errorResponse } from "@/server/http/responses";
import { requireAdmin } from "@/server/services/authorization";
import { addShioriBackground, listShioriBackgrounds, type AddedBackground } from "@/server/services/shiori-backgrounds";
import { SHIORI_UPLOAD_MAX_BYTES, type AdminShioriBackground } from "@/shared/shiori/upload";

const view = (row: AddedBackground): AdminShioriBackground => ({ ...row, createdAt: row.createdAt.toISOString() });
const noStore = { "Cache-Control": "no-store" };

/** Added backgrounds of 言の葉のしおり, without the images. Admins only. */
export async function GET(request: NextRequest): Promise<Response> {
  const actor = await requestActor(request);
  if (!actor.ok) return errorResponse(actor.error);
  const result = await listShioriBackgrounds(db(), actor.value);
  if (!result.ok) return errorResponse(result.error);
  return Response.json({ items: result.value.map(view) }, { headers: noStore });
}

/**
 * Adds one background from the raw file in the body (ADR-004 5.3). The role is checked before the
 * body is read. 201: added, disabled. 200: the same image was already there.
 */
export async function POST(request: NextRequest): Promise<Response> {
  const actor = await requestActor(request);
  if (!actor.ok) return errorResponse(actor.error);
  // Checked before reading the body, so a non-admin upload is never read; the service checks again.
  const admin = requireAdmin(actor.value);
  if (!admin.ok) return errorResponse(admin.error);
  const body = await readBinaryBody(request, SHIORI_UPLOAD_MAX_BYTES);
  if (!body.ok) return errorResponse(body.error);
  const result = await addShioriBackground(db(), actor.value, body.value);
  if (!result.ok) return errorResponse(result.error);
  return Response.json({ background: view(result.value.background) }, { status: result.value.created ? 201 : 200, headers: noStore });
}
