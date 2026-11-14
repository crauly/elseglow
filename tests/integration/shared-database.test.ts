import { randomBytes } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import postgres, { type Sql } from "postgres";
import { migrate } from "../../db/migrate";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fingerprint, outsideSnapshot, runtimeRoleExists, verifySharedDatabase } from "../../db/verify-shared";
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
    grant select (name) on public.menus to authenticator;
    grant anon to authenticator;
    insert into public.recipes (title) values ('既存のレシピ');
    -- Like Supabase's extensions schema: a view readable by PUBLIC (as pg_stat_statements is),
    -- in a schema whose USAGE is granted to the API roles only, not to PUBLIC.
    create schema extensions;
    revoke all on schema extensions from public;
    grant usage on schema extensions to anon, authenticated, service_role;
    create view extensions.stats_model as select 1 as calls;
    grant select on extensions.stats_model to public;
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
    expect(report.checks.filter((check) => check.status !== "pass")).toEqual([]);
    expect(report.ok).toBe(true);
    expect(report.outsideFingerprint).toBe(before);
  });

  it("does not pass when the exposed schemas are not visible, until the operator confirms them", async () => {
    await database.owner.unsafe("alter role authenticator reset pgrst.db_schemas");
    try {
      const unconfirmed = await verifySharedDatabase(database.owner);
      expect(unconfirmed.checks.filter((check) => check.status !== "pass").map((check) => [check.name, check.status])).toEqual([
        ["app_private is not an exposed Data API schema (authenticator pgrst.db_schemas)", "unverified"],
      ]);
      expect(unconfirmed.ok).toBe(false);
      expect((await verifySharedDatabase(database.owner, { exposedSchemasConfirmed: true })).ok).toBe(true);
    } finally {
      await database.owner.unsafe(`alter role authenticator set pgrst.db_schemas = 'public, graphql_public'`);
    }
  });

  it("notices changes to column privileges and role memberships outside app_private", async () => {
    await database.owner.unsafe("revoke select (name) on public.menus from authenticator");
    try {
      expect(fingerprint(await outsideSnapshot(database.owner))).not.toBe(before);
    } finally {
      await database.owner.unsafe("grant select (name) on public.menus to authenticator");
    }
    await database.owner.unsafe("revoke anon from authenticator");
    try {
      expect(fingerprint(await outsideSnapshot(database.owner))).not.toBe(before);
    } finally {
      await database.owner.unsafe("grant anon to authenticator");
    }
    expect(fingerprint(await outsideSnapshot(database.owner))).toBe(before);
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

  it("flags app_runtime as a member of the owner of app_private objects, also without INHERIT", async () => {
    const [owner] = await database.owner<[{ owner: string }]>`select nspowner::regrole::text as owner from pg_namespace where nspname = 'app_private'`;
    await database.owner.unsafe(`grant "${owner.owner}" to app_runtime with inherit false`);
    try {
      const failed = (await verifySharedDatabase(database.owner)).checks.filter((check) => check.status === "fail").map((check) => check.name);
      expect(failed).toContain("no API role or app_runtime owns, or is a member of the owner of, app_private objects");
    } finally {
      await database.owner.unsafe(`revoke "${owner.owner}" from app_runtime`);
    }
  });

  it("reports whether app_runtime exists, for the operator's check before the first migration", async () => {
    // Roles are cluster-wide, so on this shared local test server app_runtime may already exist
    // before a database is migrated; the operator's check on the real project expects false.
    expect(await runtimeRoleExists(database.owner)).toBe(true);
  });

  it("does not fail on a PUBLIC privilege behind a schema without USAGE, and lists it as latent", async () => {
    const report = await verifySharedDatabase(database.owner);
    expect(report.checks.filter((check) => check.status === "fail")).toEqual([]);
    const latent = report.checks.find((check) => check.name.startsWith("privileges outside app_private that app_runtime cannot reference by name"));
    expect(latent?.details).toEqual([{ object: "extensions.stats_model" }]);
    // The verifier agrees with PostgreSQL: the view cannot be reached.
    await expect(database.runtime`select calls from extensions.stats_model`).rejects.toMatchObject({ code: "42501" });
  });

  it("fails once the schema USAGE makes that privilege effective", async () => {
    await database.owner.unsafe("grant usage on schema extensions to public");
    try {
      expect(await database.runtime`select calls from extensions.stats_model`).toEqual([{ calls: 1 }]);
      const report = await verifySharedDatabase(database.owner);
      const failed = report.checks.filter((check) => check.status === "fail");
      expect(failed.map((check) => check.name)).toEqual(["app_runtime has no effective table or column access, and no CREATE, outside app_private"]);
      expect(failed[0]?.details).toEqual([{ object: "extensions.stats_model" }]);
      const latent = report.checks.find((check) => check.name.startsWith("privileges outside app_private that app_runtime cannot reference by name"));
      expect(latent?.details).toEqual([]);
    } finally {
      await database.owner.unsafe("revoke usage on schema extensions from public");
    }
  });

  it("also fails when the schema USAGE is granted to app_runtime directly", async () => {
    await database.owner.unsafe("grant usage on schema extensions to app_runtime");
    try {
      const failed = (await verifySharedDatabase(database.owner)).checks.filter((check) => check.status === "fail");
      expect(failed.map((check) => check.name)).toEqual(["app_runtime has no effective table or column access, and no CREATE, outside app_private"]);
      expect(failed[0]?.details).toEqual([{ object: "extensions.stats_model" }]);
    } finally {
      await database.owner.unsafe("revoke usage on schema extensions from app_runtime");
    }
  });

  it("flags a column the other application opened to PUBLIC, which app_runtime could use", async () => {
    await database.owner.unsafe("grant select (name) on public.menus to public");
    try {
      const failed = (await verifySharedDatabase(database.owner)).checks.filter((check) => check.status === "fail").map((check) => check.name);
      expect(failed).toEqual(["app_runtime has no effective table or column access, and no CREATE, outside app_private"]);
    } finally {
      await database.owner.unsafe("revoke select (name) on public.menus from public");
    }
  });

  it("gives the runtime role no table privilege and no CREATE in the other application's schema", async () => {
    await expect(database.runtime`select title from public.recipes`).rejects.toMatchObject({ code: "42501" });
    await expect(database.runtime.unsafe("create table public.elseglow_probe (id int)")).rejects.toMatchObject({ code: "42501" });
  });

  it("reports an exposed app_private and a leaked grant as failures", async () => {
    await database.owner.unsafe(`alter role authenticator set pgrst.db_schemas = 'public, app_private'`);
    await database.owner.unsafe("grant select on app_private.posts to anon");
    try {
      const failed = (await verifySharedDatabase(database.owner)).checks.filter((check) => check.status === "fail").map((check) => check.name);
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

/** SQL without comments; quoted strings are kept (a "--" inside a string is not a comment). */
function withoutComments(sql: string): string {
  let out = "";
  for (let i = 0; i < sql.length; i++) {
    const char = sql[i];
    if (char === "'") {
      const end = sql.indexOf("'", i + 1);
      const stop = end < 0 ? sql.length : end;
      out += sql.slice(i, stop + 1);
      i = stop;
    } else if (char === "-" && sql[i + 1] === "-") {
      const end = sql.indexOf("\n", i);
      i = end < 0 ? sql.length : end - 1;
    } else if (char === "/" && sql[i + 1] === "*") {
      const end = sql.indexOf("*/", i + 2);
      i = end < 0 ? sql.length : end + 1;
    } else out += char;
  }
  return out;
}

/** Problems with one migration's statements; empty when it acts only on app_private and app_runtime. */
function outsideStatements(sql: string): string[] {
  const text = withoutComments(sql);
  const found: string[] = [];
  const patterns: [RegExp, string][] = [
    [/\bschema\s+public\b/i, "statement on the public schema"],
    [/\bpublic\s*\.\s*\w/i, "object in the public schema"],
    [/\balter\s+system\b/i, "ALTER SYSTEM"],
    [/\b(alter|drop)\s+database\b|\bon\s+database\b/i, "database-level change"],
    [/\b(create|alter|drop)\s+role\s+(?!(if\s+exists\s+)?app_runtime\b)/i, "role other than app_runtime"],
    [/\b(create|drop|alter)\s+extension\b/i, "extension change"],
    [/\b(create|alter|drop)\s+publication\b/i, "publication change"],
    [/\bevent\s+trigger\b/i, "event trigger"],
    [/\bset\s+(local\s+|session\s+)?(role|search_path|session\s+authorization)\b/i, "role or search_path switch"],
    [/\b(create|drop|alter)\s+schema\s+(?!(if\s+(not\s+)?exists\s+)?app_private\b)/i, "schema other than app_private"],
    [/\balter\s+default\s+privileges(?![^;]*\bin\s+schema\s+app_private\b)/i, "default privileges outside app_private"],
    [/\bin\s+schema\s+app_private\s*,/i, "default privileges for more than app_private"],
    [/\bgrant\b[^;]*\bto\s+[^;]*\b(anon|authenticated|service_role|public)\b/i, "grant to PUBLIC or an API role"],
  ];
  for (const [pattern, label] of patterns) if (pattern.test(text)) found.push(label);
  // A grant without ON grants role membership.
  for (const statement of text.split(";")) {
    if (/^\s*grant\b/i.test(statement) && !/\bon\b/i.test(statement)) found.push("role membership grant");
  }
  // Every created object is qualified with app_private.
  const created = [
    ...text.matchAll(/\bcreate\s+(?:or\s+replace\s+)?(?:unique\s+)?(?:table|view|materialized\s+view|sequence|function|procedure|type|domain)\s+(?:if\s+not\s+exists\s+)?([\w."]+)/gi),
    ...text.matchAll(/\bcreate\s+(?:unique\s+)?index\s+(?:if\s+not\s+exists\s+)?[\w"]*\s*on\s+(?:only\s+)?([\w."]+)/gi),
    ...text.matchAll(/\bcreate\s+(?:or\s+replace\s+)?(?:constraint\s+)?trigger\s+[\w"]+[^;]*?\bon\s+([\w."]+)/gi),
    ...text.matchAll(/\bcreate\s+(?:or\s+replace\s+)?(?:policy|rule)\s+[\w"]+[^;]*?\bon\s+([\w."]+)/gi),
    // Statements on existing objects: an unqualified name would resolve through search_path.
    ...text.matchAll(/\b(?:alter|drop|truncate)\s+(?:table|view|materialized\s+view|sequence|function|procedure|type|domain|index)\s+(?:if\s+exists\s+)?(?:only\s+)?([\w."]+)/gi),
    // "update" also appears as a trigger event or a privilege ("before update on", "grant update on").
    ...text.matchAll(/\b(?:insert\s+into|update|delete\s+from)\s+(?:only\s+)?(?!(?:on|of|or|skip|nowait)\b)([a-z_"][\w."]*)/gi),
  ];
  for (const match of created) if (!/^app_private\./i.test(match[1] ?? "")) found.push(`unqualified or foreign object ${match[1]}`);
  return found;
}

describe("the operator procedure on a project without app_private", () => {
  it("records the baseline before the first migration and finds it unchanged afterwards", async () => {
    const base = new URL(process.env.TEST_DATABASE_URL ?? "");
    const name = `elseglow_fresh_${randomBytes(6).toString("hex")}`;
    const admin = postgres(base.toString(), { max: 1, onnotice: () => {} });
    await admin.unsafe(`create database ${name}`);
    await admin.end();
    const url = new URL(base);
    url.pathname = `/${name}`;
    const owner = postgres(url.toString(), { max: 1, onnotice: () => {} });
    try {
      await owner.unsafe(`
        do $$ begin
          if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
          if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
          if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin; end if;
        end $$;
        alter default privileges grant all on tables to anon, authenticated, service_role;
      `);
      await otherApplication(owner);
      expect((await owner`select to_regnamespace('app_private') as schema`)[0]?.schema).toBeNull();
      const baseline = await owner.begin("read only", async (tx) => fingerprint(await outsideSnapshot(tx)));
      await migrate(owner);
      expect(fingerprint(await outsideSnapshot(owner))).toBe(baseline);
      const report = await verifySharedDatabase(owner);
      expect(report.checks.filter((check) => check.status === "fail")).toEqual([]);
    } finally {
      await owner.end();
      const cleanup = postgres(base.toString(), { max: 1, onnotice: () => {} });
      await cleanup.unsafe(`drop database if exists ${name} with (force)`);
      await cleanup.end();
    }
  });
});

describe("migration files", () => {
  const files = readdirSync("db/migrations").filter((name) => name.endsWith(".sql"));

  it.each(files)("%s changes nothing outside app_private", (name) => {
    expect(outsideStatements(readFileSync(`db/migrations/${name}`, "utf8"))).toEqual([]);
  });

  it.each([
    ["revoke create on schema public from public;", "statement on the public schema"],
    ["create table recipes (id int);", "unqualified or foreign object recipes"],
    ["create index x on recipes (id);", "unqualified or foreign object recipes"],
    ["create schema chef;", "schema other than app_private"],
    ["create role helper;", "role other than app_runtime"],
    ["grant anon to app_runtime;", "role membership grant"],
    ["alter database postgres set search_path = x;", "database-level change"],
    ["alter default privileges in schema app_private, public grant all on tables to app_runtime;", "default privileges for more than app_private"],
    ["create event trigger t on ddl_command_end execute function app_private.f();", "event trigger"],
    ["select '--'; create table recipes (id int);", "unqualified or foreign object recipes"],
    ["grant select on app_private.posts to app_runtime, anon;", "grant to PUBLIC or an API role"],
    ["alter table recipes add column x int;", "unqualified or foreign object recipes"],
    ["insert into recipes values (1);", "unqualified or foreign object recipes"],
    ["update recipes set title = null;", "unqualified or foreign object recipes"],
    ["create policy p on recipes using (true);", "unqualified or foreign object recipes"],
  ])("the scan catches %s", (sql, label) => {
    expect(outsideStatements(sql)).toContain(label);
  });
});
