import "server-only";
import type { ISql, Sql } from "postgres";
import type { AccountId } from "@/server/domain/accounts";
import { SHIORI_BACKGROUND_LIMIT } from "@/shared/shiori/upload";

/**
 * Serializes additions, so the count and the duplicate check cannot race (ADR-004 5.3). Advisory
 * lock keys are database-wide, so in the shared project another application could pick the same
 * number; that would only make one side wait for the other's transaction, never change a result.
 */
const ADD_LOCK_KEY = 7_412_903_208;

export type AddedBackground = { id: string; width: number; height: number; enabled: boolean; createdAt: Date };
export type NewBackground = { webp: Buffer; width: number; height: number; sha256: string; createdBy: AccountId };
export type AddResult = { kind: "added" | "duplicate"; background: AddedBackground } | { kind: "limit" };

/** Admin list, newest first. Never selects `image` (SB-11). */
export async function listAddedBackgrounds(sql: ISql): Promise<AddedBackground[]> {
  return sql<AddedBackground[]>`
    select id, width, height, enabled, created_at as "createdAt"
    from app_private.shiori_backgrounds order by created_at desc limit ${SHIORI_BACKGROUND_LIMIT}
  `;
}

/** Ids of the enabled backgrounds, for the random pool. */
export async function enabledBackgroundIds(sql: ISql): Promise<string[]> {
  const rows = await sql<{ id: string }[]>`
    select id from app_private.shiori_backgrounds where enabled order by created_at limit ${SHIORI_BACKGROUND_LIMIT}
  `;
  return rows.map((row) => row.id);
}

/** In one transaction under the lock: an identical image returns its row; otherwise the cap, then the insert. */
export async function addBackground(sql: Sql, background: NewBackground): Promise<AddResult> {
  return sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(${ADD_LOCK_KEY})`;
    const [existing] = await tx<AddedBackground[]>`
      select id, width, height, enabled, created_at as "createdAt"
      from app_private.shiori_backgrounds where sha256 = ${background.sha256}
    `;
    if (existing) return { kind: "duplicate" as const, background: existing };
    const [count] = await tx<[{ n: number }]>`select count(*)::int as n from app_private.shiori_backgrounds`;
    if (count.n >= SHIORI_BACKGROUND_LIMIT) return { kind: "limit" as const };
    const [added] = await tx<[AddedBackground]>`
      insert into app_private.shiori_backgrounds (image, width, height, sha256, created_by)
      values (${background.webp}, ${background.width}, ${background.height}, ${background.sha256}, ${background.createdBy})
      returning id, width, height, enabled, created_at as "createdAt"
    `;
    return { kind: "added" as const, background: added };
  });
}

/** Returns false when no such row exists. */
export async function setBackgroundEnabled(sql: ISql, id: string, enabled: boolean): Promise<boolean> {
  const rows = await sql`update app_private.shiori_backgrounds set enabled = ${enabled} where id = ${id} returning id`;
  return rows.length === 1;
}

/** Physical delete (ADR-004 5.1). Returns false when no such row exists. */
export async function deleteBackground(sql: ISql, id: string): Promise<boolean> {
  const rows = await sql`delete from app_private.shiori_backgrounds where id = ${id} returning id`;
  return rows.length === 1;
}

/** What the image routes check first: enabled and the hash for the ETag, without the image. */
export async function backgroundHead(sql: ISql, id: string): Promise<{ enabled: boolean; sha256: string } | null> {
  const [row] = await sql<{ enabled: boolean; sha256: string }[]>`
    select enabled, sha256 from app_private.shiori_backgrounds where id = ${id}
  `;
  return row ?? null;
}

/** The image itself. `enabledOnly` for the public route, so a row disabled in between is not served. */
export async function backgroundImage(sql: ISql, id: string, enabledOnly: boolean): Promise<{ image: Buffer; sha256: string } | null> {
  const [row] = await sql<{ image: Buffer; sha256: string }[]>`
    select image, sha256 from app_private.shiori_backgrounds
    where id = ${id} and (enabled or not ${enabledOnly})
  `;
  return row ?? null;
}
