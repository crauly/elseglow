import { createHash } from "node:crypto";
import type { ISql, Sql } from "postgres";

/**
 * Read-only checks for running Elseglow inside a shared Supabase project (issue #12). Nothing is
 * changed: the whole run is one READ ONLY transaction. Used by the operator before and after
 * applying the migrations (docs/database.md) and by the integration tests.
 */

export const API_ROLES = ["anon", "authenticated", "service_role"] as const;
export const PRIVATE_SCHEMA = "app_private";

/** "unverified": the database does not show the fact; the operator must confirm it elsewhere. */
export type CheckStatus = "pass" | "fail" | "unverified";
export type Check = { name: string; status: CheckStatus; details: unknown };
export type SharedDatabaseReport = {
  /** True only when no check failed and every unverified check was confirmed by the operator. */
  ok: boolean;
  checks: Check[];
  /** See OUTSIDE_COVERAGE. Compare before and after applying the migrations: it must not change. */
  outsideFingerprint: string;
};
export type VerifyOptions = {
  /**
   * The operator checked Dashboard > Data API > Exposed schemas and app_private is not listed.
   * Needed when the setting is not visible in the database (hosted Supabase keeps it in the API
   * service configuration).
   */
  exposedSchemasConfirmed?: boolean;
};

/**
 * What outsideFingerprint covers, outside app_private and the role app_runtime. Not covered:
 * data, object definitions (function bodies, columns, constraints), statistics and anything the
 * database cannot show (Data API service configuration, project settings).
 */
export const OUTSIDE_COVERAGE = [
  "schema owners and ACLs",
  "table, view, sequence and foreign table owners, ACLs, RLS and forced RLS",
  "column ACLs",
  "function owners and ACLs",
  "type ACLs and language ACLs",
  "RLS policies",
  "triggers and event triggers",
  "default privileges (global and per schema)",
  "extensions and publications",
  "role attributes, settings, validity and connection limits",
  "role memberships",
  "this database's ACL and per-database role settings",
] as const;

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
    -- to_regnamespace: before the first migration app_private does not exist yet.
    where defaclnamespace = 0 or defaclnamespace <> coalesce(to_regnamespace(${PRIVATE_SCHEMA}), 0::oid)
    order by 1, 2, 3
  `;
  const roles = await sql`
    select rolname as name, rolsuper as super, rolinherit as inherit, rolcreaterole as createrole, rolcreatedb as createdb,
           rolcanlogin as login, rolreplication as replication, rolbypassrls as bypassrls, rolconnlimit as connlimit,
           coalesce(rolvaliduntil::text, '') as valid_until, coalesce(rolconfig::text, '') as config
    from pg_roles where rolname <> 'app_runtime' and rolname not like 'pg\\_%'
    order by rolname
  `;
  // Memberships between other roles. Rows involving app_runtime are Elseglow's (creating a role as
  // a non-superuser makes the creator a member of it) and are checked by verifySharedDatabase.
  const memberships = await sql`
    select m.roleid::regrole::text as role, m.member::regrole::text as member, m.admin_option as admin,
           m.inherit_option as inherit, m.set_option as set
    from pg_auth_members m
    where m.roleid::regrole::text <> 'app_runtime' and m.member::regrole::text <> 'app_runtime'
    order by 1, 2
  `;
  const columns = await sql`
    select n.nspname as schema, c.relname as table, a.attname as column, a.attacl::text as acl
    from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace
    where a.attacl is not null and n.nspname <> ${PRIVATE_SCHEMA} and n.nspname not like 'pg\\_%' and n.nspname <> 'information_schema'
    order by 1, 2, 3
  `;
  const types = await sql`
    select n.nspname as schema, t.typname as name, t.typacl::text as acl
    from pg_type t join pg_namespace n on n.oid = t.typnamespace
    where t.typacl is not null and n.nspname <> ${PRIVATE_SCHEMA}
    order by 1, 2
  `;
  const languages = await sql`select lanname as name, coalesce(lanacl::text, '') as acl from pg_language order by 1`;
  const triggers = await sql`
    select n.nspname as schema, c.relname as table, t.tgname as name, t.tgenabled::text as enabled
    from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace
    where not t.tgisinternal and n.nspname <> ${PRIVATE_SCHEMA}
    order by 1, 2, 3
  `;
  const eventTriggers = await sql`select evtname as name, evtevent as event, evtenabled::text as enabled from pg_event_trigger order by 1`;
  const extensions = await sql`
    select extname as name, extversion as version, extnamespace::regnamespace::text as schema from pg_extension order by 1
  `;
  const publications = await sql`select pubname as name, puballtables as all_tables from pg_publication order by 1`;
  const database = await sql`
    select datname as name, coalesce(datacl::text, '') as acl from pg_database where datname = current_database()
  `;
  const databaseSettings = await sql`
    select coalesce(s.setrole::regrole::text, '') as role, s.setconfig::text as config
    from pg_db_role_setting s
    where (s.setdatabase = 0 or s.setdatabase = (select oid from pg_database where datname = current_database()))
      and (s.setrole = 0 or s.setrole::regrole::text <> 'app_runtime')
    order by 1, 2
  `;
  return [schemas, relations, columns, functions, types, languages, policies, triggers, eventTriggers, defaults, extensions, publications, roles, memberships, database, databaseSettings];
}

export function fingerprint(snapshot: unknown[]): string {
  return createHash("sha256").update(JSON.stringify(snapshot)).digest("hex");
}

/** Whether app_runtime already exists: before the first migration it must not (docs/database.md). */
export async function runtimeRoleExists(sql: ISql): Promise<boolean> {
  const [row] = await sql<[{ exists: boolean }]>`select exists (select 1 from pg_roles where rolname = 'app_runtime') as exists`;
  return row.exists;
}

/** All checks, after the migrations are applied. */
export async function verifySharedDatabase(sql: Sql, options: VerifyOptions = {}): Promise<SharedDatabaseReport> {
  return sql.begin("read only", async (tx) => {
    const checks: Check[] = [];
    const add = (name: string, ok: boolean | "unverified", details: unknown) =>
      checks.push({ name, status: ok === "unverified" ? "unverified" : ok ? "pass" : "fail", details });
    const result = async (): Promise<SharedDatabaseReport> => ({
      ok: checks.every((check) => check.status === "pass" || (check.status === "unverified" && options.exposedSchemasConfirmed === true)),
      checks,
      outsideFingerprint: fingerprint(await outsideSnapshot(tx)),
    });

    const [schema] = await tx<[{ exists: boolean }]>`select exists (select 1 from pg_namespace where nspname = ${PRIVATE_SCHEMA}) as exists`;
    add("app_private exists", schema.exists, null);
    if (!schema.exists) return result();

    // 1. The Data API (PostgREST, connecting as `authenticator`) must not expose app_private.
    const exposed = await tx<{ setting: string }[]>`
      select unnest(rolconfig) as setting from pg_roles where rolname = 'authenticator'
    `;
    const schemaSetting = exposed.map((row) => row.setting).find((setting) => setting.startsWith("pgrst.db_schemas="));
    const exposedSchemas = schemaSetting ? schemaSetting.slice("pgrst.db_schemas=".length).split(",").map((name) => name.trim()) : [];
    // Absent from the database: not visible here, so it is unverified until the operator confirms it.
    add(
      "app_private is not an exposed Data API schema (authenticator pgrst.db_schemas)",
      schemaSetting ? !exposedSchemas.includes(PRIVATE_SCHEMA) : "unverified",
      schemaSetting
        ? { exposedSchemas }
        : {
            exposedSchemas: "not visible in the database",
            confirmedInDashboard: options.exposedSchemasConfirmed === true,
            action: "Check Dashboard > Data API > Exposed schemas, then rerun with --exposed-schemas-confirmed",
          },
    );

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
      where exists (select 1 from pg_roles where rolname = r) and pg_has_role(r, o, 'MEMBER')
    `;
    add("no API role or app_runtime owns, or is a member of the owner of, app_private objects", ownerMembers.length === 0, {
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

    // 6. app_runtime outside app_private. Reaching a table or view needs both a privilege on it
    // (table or column, also through PUBLIC) and USAGE on its schema, so effective access is the
    // combination; CREATE in any other schema fails on its own.
    const outsideRelations = await tx<{ object: string; schemaUsage: boolean }[]>`
      select n.nspname || '.' || c.relname as object, has_schema_privilege('app_runtime', n.oid, 'USAGE') as "schemaUsage"
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname <> ${PRIVATE_SCHEMA} and n.nspname not like 'pg\\_%' and n.nspname <> 'information_schema'
        and c.relkind in ('r', 'p', 'v', 'm', 'f')
        and exists (select 1 from pg_roles where rolname = 'app_runtime')
        and (has_table_privilege('app_runtime', c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
             or has_any_column_privilege('app_runtime', c.oid, 'SELECT,INSERT,UPDATE,REFERENCES'))
      order by 1
    `;
    const outsideCreate = await tx<{ object: string }[]>`
      select n.nspname || ' (CREATE)' as object from pg_namespace n
      where n.nspname <> ${PRIVATE_SCHEMA} and n.nspname not like 'pg\\_%' and n.nspname <> 'information_schema'
        and exists (select 1 from pg_roles where rolname = 'app_runtime') and has_schema_privilege('app_runtime', n.oid, 'CREATE')
      order by 1
    `;
    const runtimeEffective = outsideRelations
      .filter((row) => row.schemaUsage)
      .map((row) => ({ object: row.object }))
      .concat(outsideCreate);
    add(
      "app_runtime has no effective table or column access, and no CREATE, outside app_private",
      runtimeEffective.length === 0,
      runtimeEffective,
    );
    // Reported, not failed: a privilege (often from PUBLIC, e.g. extension views) behind a schema
    // app_runtime cannot reference by name: USAGE gates name lookup, not access by OID. It becomes
    // effective if the schema's owner grants USAGE later (the fingerprint also changes then).
    add(
      "privileges outside app_private that app_runtime cannot reference by name for lack of schema USAGE (informational)",
      true,
      outsideRelations.filter((row) => !row.schemaUsage).map((row) => ({ object: row.object })),
    );

    // 7. Accepted residual, reported only: PostgreSQL gives PUBLIC (and so app_runtime) EXECUTE on
    // functions unless their owner revoked it. Elseglow does not change other applications'
    // functions; a function still needs its own table privileges unless it is SECURITY DEFINER.
    const executable = await tx<{ function: string; securityDefiner: boolean }[]>`
      select p.oid::regprocedure::text as function, p.prosecdef as "securityDefiner"
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname <> ${PRIVATE_SCHEMA} and n.nspname not like 'pg\\_%' and n.nspname <> 'information_schema'
        and exists (select 1 from pg_roles where rolname = 'app_runtime')
        and has_schema_privilege('app_runtime', n.oid, 'USAGE') and has_function_privilege('app_runtime', p.oid, 'EXECUTE')
      order by 1
    `;
    add("functions outside app_private that app_runtime may execute through PUBLIC (informational)", true, executable);

    return result();
  });
}
