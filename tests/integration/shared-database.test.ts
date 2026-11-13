import { readFileSync, readdirSync } from "node:fs";
import type { Sql } from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fingerprint, outsideSnapshot, verifySharedDatabase } from "../../db/verify-shared";
import { createTestDatabase, type TestDatabase } from "./test-database";

// GitHub issue #12: Elseglow shares a Supabase project with another application (Chef AI). Its
// migrations must leave the other application's public schema, grants, RLS, default privileges
// and Data API settings exactly as they were, and keep app_private out of the API roles' reach.
// This models that project locally; it never connects to the real one.

/** A stand-in for the other application's public schema with Supabase-style grants and RLS. */
async function otherApplication(owner: Sql): Promise<void> {
  await owner.unsafe(`
    do $$ begin
      if not exists (select 1 from pg_roles where rolname = 'authenticator') then
        create role authenticator noinherit login;
      end if;
    end $$;
    alter role authenticator set pgrst.db_schemas = 'public, graphql_public';
    grant usage on schema public to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
    alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
    create table public.recipes (id bigint generated always as identity primary key, title text not null, owner_id uuid);
    create table public.menus (id bigint generated always as identity primary key, name text not null);
    alter table public.recipes enable row level security;
    create policy recipes_read on public.recipes for select to anon, authenticated using (true);
    create function public.recipe_count() returns bigint language sql stable as 'select count(*) from public.recipes';
    insert into public.recipes (title) values ('既存のレシピ');
  `);
}

let database: TestDatabase;
let before: string;

beforeAll(async () => {
  database = await createTestDatabase({
    beforeMigrate: async (owner) => {
      await otherApplication(owner);
      before = fingerprint(await outsideSnapshot(owner));
    },
  });
});

afterAll(async () => {
  await database?.drop();
});

describe("Elseglow in a shared Supabase project", () => {
  it("leaves every schema other than app_private unchanged: grants, owners, RLS, policies, defaults, roles", async () => {
    expect(fingerprint(await outsideSnapshot(database.owner))).toBe(before);
    // The other application keeps working for its API roles.
    const rows = await database.owner.begin(async (tx) => {
      await tx.unsafe("set local role anon");
      return tx`select title from public.recipes`;
    });
    expect(rows).toEqual([{ title: "既存のレシピ" }]);
  });

  it("passes the read-only shared-database verification", async () => {
    const report = await verifySharedDatabase(database.owner);
    expect(report.checks.filter((check) => !check.ok)).toEqual([]);
    expect(report.ok).toBe(true);
    expect(report.outsideFingerprint).toBe(before);
  });

  it("seals every app_private object against PUBLIC and the API roles, despite global default grants", async () => {
    const leaks = await database.owner<{ object: string; grantee: string }[]>`
      select c.relname as object, coalesce(nullif(a.grantee::regrole::text, '-'), 'public') as grantee
      from pg_class c join pg_namespace n on n.oid = c.relnamespace, aclexplode(coalesce(c.relacl, acldefault('r'::"char", c.relowner))) a
      where n.nspname = 'app_private' and (a.grantee = 0 or a.grantee::regrole::text in ('anon', 'authenticated', 'service_role'))
      union all
      select p.proname, coalesce(nullif(a.grantee::regrole::text, '-'), 'public')
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace, aclexplode(coalesce(p.proacl, acldefault('f'::"char", p.proowner))) a
      where n.nspname = 'app_private' and (a.grantee = 0 or a.grantee::regrole::text in ('anon', 'authenticated', 'service_role'))
    `;
    expect(leaks).toEqual([]);
    for (const role of ["anon", "authenticated", "service_role"]) {
      await expect(
        database.owner.begin(async (tx) => {
          await tx.unsafe(`set local role ${role}`);
          await tx`select 1 from app_private.posts limit 1`;
        }),
      ).rejects.toMatchObject({ code: "42501" });
    }
  });

  it("gives the runtime role nothing in the other application's schema", async () => {
    await expect(database.runtime`select title from public.recipes`).rejects.toMatchObject({ code: "42501" });
    await expect(database.runtime.unsafe("create table public.elseglow_probe (id int)")).rejects.toMatchObject({ code: "42501" });
  });

  it("reports an exposed app_private and a leaked grant as failures", async () => {
    await database.owner.unsafe(`alter role authenticator set pgrst.db_schemas = 'public, app_private'`);
    await database.owner.unsafe("grant select on app_private.posts to anon");
    try {
      const failed = (await verifySharedDatabase(database.owner)).checks.filter((check) => !check.ok).map((check) => check.name);
      expect(failed).toEqual([
        "app_private is not an exposed Data API schema (authenticator pgrst.db_schemas)",
        "no table, sequence or function privilege in app_private for PUBLIC or API roles",
      ]);
    } finally {
      await database.owner.unsafe("revoke select on app_private.posts from anon");
      await database.owner.unsafe(`alter role authenticator set pgrst.db_schemas = 'public, graphql_public'`);
    }
  });
});

describe("migration files", () => {
  // Statements that would act on the shared project outside app_private.
  const forbidden: [RegExp, string][] = [
    [/\bschema\s+public\b/i, "statement on the public schema"],
    [/\bpublic\s*\.\s*\w/i, "object in the public schema"],
    [/\balter\s+system\b/i, "ALTER SYSTEM"],
    [/\balter\s+role\s+(?!app_runtime\b)/i, "ALTER ROLE on a role other than app_runtime"],
    [/\b(create|drop)\s+extension\b/i, "extension change"],
    [/\balter\s+default\s+privileges(?![^;]*\bin\s+schema\s+app_private\b)/i, "default privileges outside app_private"],
    [/\b(create|alter)\s+publication\b/i, "publication change"],
    [/\bgrant\b[^;]*\bto\s+(anon|authenticated|service_role|public)\b/i, "grant to PUBLIC or an API role"],
  ];
  const files = readdirSync("db/migrations").filter((name) => name.endsWith(".sql"));

  it.each(files)("%s changes nothing outside app_private", (name) => {
    // Comments are documentation, not statements.
    const sql = readFileSync(`db/migrations/${name}`, "utf8").replace(/--.*$/gm, "");
    const found = forbidden.filter(([pattern]) => pattern.test(sql)).map(([, label]) => label);
    expect(found).toEqual([]);
  });
});
