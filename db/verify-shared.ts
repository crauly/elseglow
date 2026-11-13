import { createHash } from "node:crypto";
import type { ISql, Sql } from "postgres";

/**
 * Read-only checks for running Elseglow inside a shared Supabase project (issue #12). Nothing is
 * changed: the whole run is one READ ONLY transaction. Used by the operator before and after
 * applying the migrations (docs/database.md) and by the integration tests.
 */

export const API_ROLES = ["anon", "authenticated", "service_role"] as const;
export const PRIVATE_SCHEMA = "app_private";

export type Check = { name: string; ok: boolean; details: unknown };
export type SharedDatabaseReport = {
  ok: boolean;
  checks: Check[];
  /**
   * SHA-256 over the privileges, owners, RLS flags, policies and default privileges of every
   * schema other than app_private. Compare the value before and after applying the migrations:
   * it must not change.
   */
  outsideFingerprint: string;
};

/** Privileges, owners and RLS settings of everything outside app_private, in a stable order. */
export async function outsideSnapshot(sql: ISql): Promise<unknown[]> {
  const schemas = await sql`
    select nspname as name, nspowner::regrole::text as owner, coalesce(nspacl::text, '') as acl
    from pg_namespace
    where nspname <> ${PRIVATE_SCHEMA} and nspname not like 'pg\\_%' and nspname <> 'information_schema'
    order by nspname
  `;
  const relations = await sql`
    select n.nspname as schema, c.relname as name, c.relkind::text as kind, c.relowner::regrole::text as owner,
           coalesce(c.relacl::text, '') as acl, c.relrowsecurity as rls, c.relforcerowsecurity as force_rls
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname <> ${PRIVATE_SCHEMA} and n.nspname not like 'pg\\_%' and n.nspname <> 'information_schema'
      and c.relkind in ('r', 'p', 'v', 'm', 'S', 'f')
    order by 1, 2
  `;
  const functions = await sql`
    select n.nspname as schema, p.oid::regprocedure::text as name, p.proowner::regrole::text as owner, coalesce(p.proacl::text, '') as acl
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname <> ${PRIVATE_SCHEMA} and n.nspname not like 'pg\\_%' and n.nspname <> 'information_schema'
    order by 1, 2
  `;
  const policies = await sql`
    select schemaname as schema, tablename as table, policyname as name, permissive, roles::text as roles,
           cmd, coalesce(qual, '') as qual, coalesce(with_check, '') as with_check
    from pg_policies where schemaname <> ${PRIVATE_SCHEMA}
    order by 1, 2, 3
  `;
  const defaults = await sql`
    select defaclrole::regrole::text as role, coalesce(defaclnamespace::regnamespace::text, '') as schema,
           defaclobjtype::text as type, defaclacl::text as acl
    from pg_default_acl
    where defaclnamespace = 0 or defaclnamespace <> ${PRIVATE_SCHEMA}::regnamespace
    order by 1, 2, 3
  `;
  const roles = await sql`
    select rolname as name, rolsuper as super, rolinherit as inherit, rolcreaterole as createrole, rolcreatedb as createdb,
           rolcanlogin as login, rolbypassrls as bypassrls, coalesce(rolconfig::text, '') as config
    from pg_roles where rolname <> 'app_runtime' and rolname not like 'pg\\_%'
    order by rolname
  `;
  return [schemas, relations, functions, policies, defaults, roles];
}

export function fingerprint(snapshot: unknown[]): string {
  return createHash("sha256").update(JSON.stringify(snapshot)).digest("hex");
}

/** All checks; `ok` is true only when every check passes. Requires the migrations to be applied. */
export async function verifySharedDatabase(sql: Sql): Promise<SharedDatabaseReport> {
  return sql.begin("read only", async (tx) => {
    const checks: Check[] = [];
    const add = (name: string, ok: boolean, details: unknown) => checks.push({ name, ok, details });

    const [schema] = await tx<[{ exists: boolean }]>`select exists (select 1 from pg_namespace where nspname = ${PRIVATE_SCHEMA}) as exists`;
    add("app_private exists", schema.exists, null);
    if (!schema.exists) {
      return { ok: false, checks, outsideFingerprint: fingerprint(await outsideSnapshot(tx)) };
    }

    // 1. The Data API (PostgREST, connecting as `authenticator`) must not expose app_private.
    const exposed = await tx<{ setting: string }[]>`
      select unnest(rolconfig) as setting from pg_roles where rolname = 'authenticator'
    `;
    const schemaSetting = exposed.map((row) => row.setting).find((setting) => setting.startsWith("pgrst.db_schemas="));
    const exposedSchemas = schemaSetting ? schemaSetting.slice("pgrst.db_schemas=".length).split(",").map((name) => name.trim()) : [];
    add("app_private is not an exposed Data API schema (authenticator pgrst.db_schemas)", !exposedSchemas.includes(PRIVATE_SCHEMA), {
      exposedSchemas: schemaSetting ? exposedSchemas : "not set on authenticator (check Dashboard > Data API > Exposed schemas)",
    });

    // 2. No privilege for PUBLIC or the API roles on the schema or on any object in it.
    const schemaAcl = await tx<{ grantee: string; privilege: string }[]>`
      select coalesce(nullif(a.grantee::regrole::text, '-'), 'public') as grantee, a.privilege_type as privilege
      from pg_namespace n, aclexplode(n.nspacl) a
      where n.nspname = ${PRIVATE_SCHEMA} and (a.grantee = 0 or a.grantee::regrole::text = any(${API_ROLES as unknown as string[]}))
    `;
    add("no schema privilege on app_private for PUBLIC or API roles", schemaAcl.length === 0, schemaAcl);

    const objectAcl = await tx<{ object: string; grantee: string; privilege: string }[]>`
      select c.relname as object, coalesce(nullif(a.grantee::regrole::text, '-'), 'public') as grantee, a.privilege_type as privilege
      from pg_class c join pg_namespace n on n.oid = c.relnamespace, aclexplode(coalesce(c.relacl, acldefault((case when c.relkind = 'S' then 's' else 'r' end)::"char", c.relowner))) a
      where n.nspname = ${PRIVATE_SCHEMA} and c.relkind in ('r', 'p', 'v', 'm', 'S', 'f')
        and (a.grantee = 0 or a.grantee::regrole::text = any(${API_ROLES as unknown as string[]}))
      union all
      select p.oid::regprocedure::text, coalesce(nullif(a.grantee::regrole::text, '-'), 'public'), a.privilege_type
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace, aclexplode(coalesce(p.proacl, acldefault('f'::"char", p.proowner))) a
      where n.nspname = ${PRIVATE_SCHEMA} and (a.grantee = 0 or a.grantee::regrole::text = any(${API_ROLES as unknown as string[]}))
    `;
    add("no table, sequence or function privilege in app_private for PUBLIC or API roles", objectAcl.length === 0, objectAcl);

    // Effective access, including through role membership.
    const effective = await tx<{ role: string; usage: boolean }[]>`
      select r as role, has_schema_privilege(r, ${PRIVATE_SCHEMA}, 'USAGE') as usage
      from unnest(${API_ROLES as unknown as string[]}::text[]) r where exists (select 1 from pg_roles where rolname = r)
    `;
    add("API roles have no effective USAGE on app_private", effective.every((row) => !row.usage), effective);

    // 3. Owners: API roles and app_runtime must not own, or be members of the owner of, app_private objects.
    const owners = await tx<{ owner: string }[]>`
      select distinct nspowner::regrole::text as owner from pg_namespace where nspname = ${PRIVATE_SCHEMA}
      union select distinct c.relowner::regrole::text from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = ${PRIVATE_SCHEMA}
      union select distinct p.proowner::regrole::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = ${PRIVATE_SCHEMA}
    `;
    const ownerMembers = await tx<{ role: string; owner: string }[]>`
      select r as role, o as owner
      from unnest(${[...API_ROLES, "app_runtime"]}::text[]) r, unnest(${owners.map((row) => row.owner)}::text[]) o
      where exists (select 1 from pg_roles where rolname = r) and pg_has_role(r, o, 'USAGE')
    `;
    add("no API role or app_runtime owns or inherits the owner of app_private objects", ownerMembers.length === 0, {
      owners: owners.map((row) => row.owner),
      members: ownerMembers,
    });

    // 4. Default privileges in app_private or globally that would grant to PUBLIC/API roles.
    const defaults = await tx<{ role: string; schema: string; type: string; grantee: string }[]>`
      select d.defaclrole::regrole::text as role, case when d.defaclnamespace = 0 then '(global)' else d.defaclnamespace::regnamespace::text end as schema,
             d.defaclobjtype::text as type, coalesce(nullif(a.grantee::regrole::text, '-'), 'public') as grantee
      from pg_default_acl d, aclexplode(d.defaclacl) a
      where (d.defaclnamespace = 0 or d.defaclnamespace = ${PRIVATE_SCHEMA}::regnamespace)
        and (a.grantee = 0 or a.grantee::regrole::text = any(${API_ROLES as unknown as string[]}))
    `;
    // Reported, not failed: global defaults belong to the shared project and must not be changed by
    // Elseglow. They are harmless while every migration seals what it creates (checked above).
    add("default privileges that would reach new app_private objects (informational)", true, defaults);

    // 5. Runtime role attributes and memberships.
    const [runtime] = await tx<[{ exists: boolean; super: boolean; createrole: boolean; createdb: boolean; bypassrls: boolean; replication: boolean; inherit: boolean; memberships: number }?]>`
      select true as exists, rolsuper as super, rolcreaterole as createrole, rolcreatedb as createdb, rolbypassrls as bypassrls,
             rolreplication as replication, rolinherit as inherit,
             (select count(*)::int from pg_auth_members m where m.member = r.oid) as memberships
      from pg_roles r where rolname = 'app_runtime'
    `;
    add(
      "app_runtime is a plain role without elevated attributes or memberships",
      Boolean(runtime && !runtime.super && !runtime.createrole && !runtime.createdb && !runtime.bypassrls && !runtime.replication && !runtime.inherit && runtime.memberships === 0),
      runtime ?? "missing",
    );

    // 6. app_runtime outside app_private: no object privileges and no CREATE in any other schema.
    const runtimeOutside = await tx<{ object: string }[]>`
      select n.nspname || '.' || c.relname as object
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname <> ${PRIVATE_SCHEMA} and n.nspname not like 'pg\\_%' and n.nspname <> 'information_schema'
        and c.relkind in ('r', 'p', 'v', 'm', 'f')
        and exists (select 1 from pg_roles where rolname = 'app_runtime')
        and has_table_privilege('app_runtime', c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
      union all
      select n.nspname || ' (CREATE)' from pg_namespace n
      where n.nspname <> ${PRIVATE_SCHEMA} and n.nspname not like 'pg\\_%' and n.nspname <> 'information_schema'
        and exists (select 1 from pg_roles where rolname = 'app_runtime') and has_schema_privilege('app_runtime', n.oid, 'CREATE')
    `;
    add("app_runtime has no table privilege or CREATE outside app_private", runtimeOutside.length === 0, runtimeOutside);

    return { ok: checks.every((check) => check.ok), checks, outsideFingerprint: fingerprint(await outsideSnapshot(tx)) };
  });
}
