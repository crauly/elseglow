import type { NextRequest } from "next/server";
import { db } from "@/server/db/client";
import { imageResponse } from "@/server/http/binary";
import { publicShioriBackground } from "@/server/services/shiori-backgrounds";

/** An enabled added background of 言の葉のしおり. Disabled, deleted or unknown ids answer 404. */
export async function GET(request: NextRequest, { params }: RouteContext<"/shiori/backgrounds/[id]">): Promise<Response> {
  return imageResponse(await publicShioriBackground(db(), (await params).id, request.headers.get("if-none-match")));
}
