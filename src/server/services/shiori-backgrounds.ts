import "server-only";
import type { ISql, Sql } from "postgres";
import { z } from "zod";
import { appError, type AppError } from "@/server/errors";
import {
  addBackground,
  backgroundHead,
  backgroundImage,
  deleteBackground,
  enabledBackgroundIds,
  listAddedBackgrounds,
  setBackgroundEnabled,
  type AddedBackground,
} from "@/server/repositories/shiori-backgrounds";
import { requireAdmin, type Actor } from "@/server/services/authorization";
import { convertBackground } from "@/server/shiori/convert";
import { err, ok, type Result } from "@/shared/result";
import { builtInBackgrounds, type ShioriBackground } from "@/shared/shiori/backgrounds";

/**
 * Backgrounds of 言の葉のしおり that admins add (ADR-004 5). Every admin function starts with
 * requireAdmin on the actor resolved from the session and the DB role on this request.
 */
const idSchema = z.uuid();
const validId = (id: string) => idSchema.safeParse(id).success;

export type { AddedBackground };

export const addedBackgroundSrc = (id: string) => `/shiori/backgrounds/${id}`;

/**
 * The random pool for the page: the 5 built-in backgrounds plus the enabled added ones. When the
 * list cannot be read, the page still works with the built-in ones (SB-02).
 */
export async function shioriBackgroundCandidates(sql: ISql): Promise<ShioriBackground[]> {
  const builtIn = builtInBackgrounds();
  try {
    const ids = await enabledBackgroundIds(sql);
    return [...builtIn, ...ids.map((id) => ({ id, src: addedBackgroundSrc(id) }))];
  } catch {
    return builtIn;
  }
}

export async function listShioriBackgrounds(sql: ISql, actor: Actor): Promise<Result<AddedBackground[], AppError>> {
  const admin = requireAdmin(actor);
  if (!admin.ok) return admin;
  return ok(await listAddedBackgrounds(sql));
}

/** Converts and stores one image, disabled. An identical image returns the existing row. */
export async function addShioriBackground(
  sql: Sql,
  actor: Actor,
  input: Uint8Array,
): Promise<Result<{ created: boolean; background: AddedBackground }, AppError>> {
  const admin = requireAdmin(actor);
  if (!admin.ok) return admin;
  const converted = await convertBackground(input);
  if (!converted.ok) return err(appError("validation_failed", [converted.error]));
  const result = await addBackground(sql, { ...converted.value, createdBy: admin.value.accountId });
  if (result.kind === "limit") return err(appError("conflict", ["background_limit"]));
  return ok({ created: result.kind === "added", background: result.background });
}

export async function setShioriBackgroundEnabled(sql: ISql, actor: Actor, id: string, enabled: boolean): Promise<Result<void, AppError>> {
  const admin = requireAdmin(actor);
  if (!admin.ok) return admin;
  if (!validId(id) || !(await setBackgroundEnabled(sql, id, enabled))) return err(appError("not_found"));
  return ok(undefined);
}

export async function deleteShioriBackground(sql: ISql, actor: Actor, id: string): Promise<Result<void, AppError>> {
  const admin = requireAdmin(actor);
  if (!admin.ok) return admin;
  if (!validId(id) || !(await deleteBackground(sql, id))) return err(appError("not_found"));
  return ok(undefined);
}

export type ImageAnswer = { kind: "image"; image: Buffer; etag: string } | { kind: "not_modified"; etag: string } | { kind: "missing" };

const etagOf = (sha256: string) => `"${sha256}"`;
const matches = (ifNoneMatch: string | null, etag: string) =>
  ifNoneMatch !== null && ifNoneMatch.split(",").some((value) => value.trim().replace(/^W\//, "") === etag);

/**
 * One image for the public route (enabled only) or the admin preview (also disabled). The
 * `enabled` flag is read on every request, so disabling or deleting takes effect at once and a
 * matching ETag never turns a missing image into 304 (SB-09).
 */
async function imageAnswer(sql: ISql, id: string, ifNoneMatch: string | null, enabledOnly: boolean): Promise<ImageAnswer> {
  if (!validId(id)) return { kind: "missing" };
  const head = await backgroundHead(sql, id);
  if (!head || (enabledOnly && !head.enabled)) return { kind: "missing" };
  const etag = etagOf(head.sha256);
  if (matches(ifNoneMatch, etag)) return { kind: "not_modified", etag };
  const row = await backgroundImage(sql, id, enabledOnly);
  return row ? { kind: "image", image: row.image, etag: etagOf(row.sha256) } : { kind: "missing" };
}

export const publicShioriBackground = (sql: ISql, id: string, ifNoneMatch: string | null) => imageAnswer(sql, id, ifNoneMatch, true);

export async function previewShioriBackground(
  sql: ISql,
  actor: Actor,
  id: string,
  ifNoneMatch: string | null,
): Promise<Result<ImageAnswer, AppError>> {
  const admin = requireAdmin(actor);
  if (!admin.ok) return admin;
  return ok(await imageAnswer(sql, id, ifNoneMatch, false));
}
