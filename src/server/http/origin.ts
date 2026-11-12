import "server-only";
import { appError, type AppError } from "@/server/errors";
import { err, ok, type Result } from "@/shared/result";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Shared Origin check for state-changing requests (TD v0.3 §4).
 * Together with SameSite=Lax session cookies this is the CSRF defense.
 * A missing Origin header on an unsafe method is rejected.
 */
export function checkOrigin(
  method: string,
  originHeader: string | null,
  allowedOrigin: string,
): Result<void, AppError> {
  if (SAFE_METHODS.has(method.toUpperCase())) {
    return ok(undefined);
  }
  return originHeader === allowedOrigin ? ok(undefined) : err(appError("origin_rejected"));
}
