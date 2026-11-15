import "server-only";
import { appError, type AppError } from "@/server/errors";
import type { ImageAnswer } from "@/server/services/shiori-backgrounds";
import { err, ok, type Result } from "@/shared/result";

/**
 * Reads a binary request body of at most `maxBytes`. A declared Content-Length over the limit is
 * refused before reading; otherwise reading stops as soon as the limit is passed (ADR-004 5.3).
 */
export async function readBinaryBody(request: Request, maxBytes: number): Promise<Result<Uint8Array, AppError>> {
  const declared = Number(request.headers.get("content-length") ?? "NaN");
  if (Number.isFinite(declared) && declared > maxBytes) return err(appError("payload_too_large"));
  if (!request.body) return err(appError("validation_failed"));
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        return err(appError("payload_too_large"));
      }
      chunks.push(value);
    }
  } catch {
    return err(appError("validation_failed"));
  }
  if (total === 0) return err(appError("validation_failed"));
  const body = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return ok(body);
}

/** Answers for the background image routes: fixed type, no sniffing, revalidated on every use. */
export function imageResponse(answer: ImageAnswer): Response {
  const headers = { "Cache-Control": "no-cache", "X-Content-Type-Options": "nosniff" };
  if (answer.kind === "missing") return new Response(null, { status: 404, headers: { ...headers, "Cache-Control": "no-store" } });
  if (answer.kind === "not_modified") return new Response(null, { status: 304, headers: { ...headers, ETag: answer.etag } });
  return new Response(new Uint8Array(answer.image), { status: 200, headers: { ...headers, "Content-Type": "image/webp", ETag: answer.etag } });
}
