import "server-only";
import postgres, { type Sql } from "postgres";
import { serverEnv } from "@/server/config/env";

/**
 * Options shared by the app and the integration tests.
 * - prepare: false works with the Supabase transaction pooler as well as direct connections.
 * - query_timeout keeps a stalled pooler from hanging a request.
 */
export const RUNTIME_DB_OPTIONS = {
  max: 3,
  prepare: false,
  idle_timeout: 20,
  connect_timeout: 10,
  query_timeout: 15,
  onnotice: () => {},
} as const;

let client: Sql | undefined;

/** Database client for the app_runtime role. Server-only. */
export function db(): Sql {
  client ??= postgres(serverEnv().DATABASE_URL, RUNTIME_DB_OPTIONS);
  return client;
}
