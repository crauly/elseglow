import "server-only";
import type { ISql } from "postgres";

/** Point limit for new posts (AC04), from app_settings, the single source for the limit. */
export async function getPostPointLimit(sql: ISql): Promise<number> {
  const [row] = await sql<[{ value: unknown }?]>`
    select value from app_private.app_settings where key = 'post_point_limit'
  `;
  const value = row?.value;
  if (typeof value !== "number" || !Number.isInteger(value) || value <= 0) {
    throw new Error("app_settings.post_point_limit is missing or invalid");
  }
  return value;
}
