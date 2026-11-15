import "server-only";
import type { AppError, AppErrorCode } from "@/server/errors";

const STATUS_BY_CODE: Record<AppErrorCode, number> = {
  unauthenticated: 401,
  forbidden: 403,
  origin_rejected: 403,
  not_found: 404,
  conflict: 409,
  validation_failed: 422,
  rate_limited: 429,
  payload_too_large: 413,
};

/** Error responses carry the code and, for format errors, the rule ids. No internal ids, SQL or stack traces. */
export function errorResponse(error: AppError): Response {
  return Response.json(
    error.rules ? { error: error.code, rules: error.rules } : { error: error.code },
    { status: STATUS_BY_CODE[error.code], headers: { "Cache-Control": "no-store" } },
  );
}
