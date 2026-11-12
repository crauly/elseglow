import "server-only";
import type { z } from "zod";
import { appError, type AppError } from "@/server/errors";
import { err, ok, type Result } from "@/shared/result";

const DEFAULT_MAX_BODY_CHARS = 4096;

/** Reads a small JSON body and validates it. Any problem is reported as validation_failed. */
export async function parseJsonBody<S extends z.ZodType>(
  request: Request,
  schema: S,
  maxChars: number = DEFAULT_MAX_BODY_CHARS,
): Promise<Result<z.infer<S>, AppError>> {
  let text: string;
  try {
    text = await request.text();
  } catch {
    return err(appError("validation_failed"));
  }
  if (text.length > maxChars) {
    return err(appError("validation_failed"));
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return err(appError("validation_failed"));
  }
  const parsed = schema.safeParse(json);
  return parsed.success ? ok(parsed.data) : err(appError("validation_failed"));
}
