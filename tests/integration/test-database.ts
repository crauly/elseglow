import { randomBytes } from "node:crypto";
import postgres, { type Sql } from "postgres";
import { migrate } from "../../db/migrate";
import { RUNTIME_DB_OPTIONS } from "@/server/db/client";

const RUNTIME_TEST_PASSWORD = "runtime-test-only";

export type TestDatabase = {
  /** Migration/owner connection, used only for setup and for operator-only steps. */
  owner: Sql;
  /** Connection as app_runtime with the same options the app uses. */
  runtime: Sql;
  /** Connection URL of the app_runtime role, for code that builds its own client (DATABASE_URL). */
  runtimeUrl: string;
  drop: () => Promise<void>;
};

function adminUrl(): URL {
  const value = process.env.TEST_DATABASE_URL;
  if (!value) {
    throw new Error(
      "TEST_DATABASE_URL is not set. Start the local test database with `npm run test:db:up` " +
        "and use the URL printed in docs/database.md. Never point it at a shared or production database.",
    );
  }
  return new URL(value);
}

export type TestDatabaseOptions = {
  /** Runs as the owner before the migrations, e.g. to model another application's public schema. */
  beforeMigrate?: (owner: Sql) => Promise<void>;
};

/** Creates an isolated database on the local test server, with Supabase-like API roles, and migrates it. */
export async function createTestDatabase(options: TestDatabaseOptions = {}): Promise<TestDatabase> {
  const base = adminUrl();
  const name = `elseglow_test_${randomBytes(6).toString("hex")}`;
  const admin = postgres(base.toString(), { max: 1, onnotice: () => {} });

  await admin.unsafe(`create database ${name}`);
  await admin.unsafe(`
    do $$ begin
      if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
      if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
      if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin; end if;
    end $$;
  `);
  await admin.end();

  const ownerUrl = new URL(base);
  ownerUrl.pathname = `/${name}`;
  const owner = postgres(ownerUrl.toString(), { max: 1, onnotice: () => {} });
  // Worst case for the Supabase API roles in a shared project: they already hold schema usage,
  // schema-level and global default privileges on every new table, sequence and function (as a
  // Supabase project grants them for its public schema). The migrations must seal app_private.
  await owner.unsafe(`
    create schema app_private;
    grant usage on schema app_private to anon, authenticated, service_role;
    alter default privileges in schema app_private grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema app_private grant all on sequences to anon, authenticated, service_role;
    alter default privileges grant all on tables to anon, authenticated, service_role;
    alter default privileges grant all on sequences to anon, authenticated, service_role;
    alter default privileges grant execute on functions to anon, authenticated, service_role;
  `);
  await options.beforeMigrate?.(owner);
  await migrate(owner);
  // Operator step from docs/database.md; only the test cluster sees this password.
  await owner.unsafe(`alter role app_runtime with login password '${RUNTIME_TEST_PASSWORD}'`);

  const runtimeUrl = new URL(ownerUrl);
  runtimeUrl.username = "app_runtime";
  runtimeUrl.password = RUNTIME_TEST_PASSWORD;
  const runtime = postgres(runtimeUrl.toString(), RUNTIME_DB_OPTIONS);

  return {
    owner,
    runtime,
    runtimeUrl: runtimeUrl.toString(),
    drop: async () => {
      await runtime.end();
      await owner.end();
      const cleanup = postgres(base.toString(), { max: 1, onnotice: () => {} });
      await cleanup.unsafe(`drop database if exists ${name} with (force)`);
      await cleanup.end();
    },
  };
}
