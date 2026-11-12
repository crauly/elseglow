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
] as const;

export type AppErrorCode = (typeof APP_ERROR_CODES)[number];

export type AppError = { code: AppErrorCode };

export const appError = (code: AppErrorCode): AppError => ({ code });
