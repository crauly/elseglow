/**
 * Limits for backgrounds that an admin adds (ADR-004 5.3). The browser checks the file size
 * before sending; the server enforces every limit again.
 */
export const SHIORI_UPLOAD_MAX_BYTES = 3 * 1024 * 1024;
export const SHIORI_OUTPUT_MAX_BYTES = 1024 * 1024;
export const SHIORI_INPUT_MAX_PIXELS = 25_000_000;
export const SHIORI_OUTPUT_MAX_SIDE = 1920;
export const SHIORI_WEBP_QUALITY = 85;
export const SHIORI_BACKGROUND_LIMIT = 20;

/** Why an image was refused. Sent to the admin as `rules`, shown through the message catalog. */
export const SHIORI_IMAGE_PROBLEMS = [
  "image_too_large",
  "image_format",
  "image_animated",
  "image_too_many_pixels",
  "image_output_too_large",
  "image_unreadable",
  "background_limit",
] as const;
export type ShioriImageProblem = (typeof SHIORI_IMAGE_PROBLEMS)[number];

export const isShioriImageProblem = (value: unknown): value is ShioriImageProblem =>
  typeof value === "string" && (SHIORI_IMAGE_PROBLEMS as readonly string[]).includes(value);

/** Size check in the browser, before anything is sent (SB-13). */
export const fitsUploadLimit = (size: number): boolean => size > 0 && size <= SHIORI_UPLOAD_MAX_BYTES;

export type UploadOutcome =
  | { kind: "added" }
  | { kind: "duplicate" }
  | { kind: "refused"; problem: ShioriImageProblem }
  | { kind: "failed" };

/**
 * Maps the server's answer to what the admin is told. A 413 from the platform (body over its
 * limit, no JSON) gets the same gentle message as the browser check (SB-13).
 */
export function uploadOutcome(status: number, body: unknown): UploadOutcome {
  if (status === 201) return { kind: "added" };
  if (status === 200) return { kind: "duplicate" };
  if (status === 413) return { kind: "refused", problem: "image_too_large" };
  const rules = typeof body === "object" && body !== null && "rules" in body ? (body as { rules: unknown }).rules : null;
  const first = Array.isArray(rules) ? rules[0] : null;
  if ((status === 409 || status === 422) && isShioriImageProblem(first)) return { kind: "refused", problem: first };
  return { kind: "failed" };
}

/** One added background as the admin screen sees it. The image itself comes from the preview route. */
export type AdminShioriBackground = { id: string; width: number; height: number; enabled: boolean; createdAt: string };

export const adminPreviewSrc = (id: string) => `/api/admin/shiori-backgrounds/${encodeURIComponent(id)}/image`;
