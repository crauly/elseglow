import "server-only";

/** Error codes returned by services. Handlers map them to HTTP; messages for users live in the UI catalogs. */
export const APP_ERROR_CODES = [
  "unauthenticated",
  "forbidden",
  "origin_rejected",
  "not_found",
  "conflict",
  "validation_failed",
  "rate_limited",
  "payload_too_large",
] as const;

export type AppErrorCode = (typeof APP_ERROR_CODES)[number];

/** `rules`: ids of the format or policy rules a text breaks, safe to show to its author. */
export type AppError = { code: AppErrorCode; rules?: string[] };

export const appError = (code: AppErrorCode, rules?: string[]): AppError => (rules ? { code, rules } : { code });
