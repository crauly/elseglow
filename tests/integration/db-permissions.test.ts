import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migrate } from "../../db/migrate";
import { createTestDatabase, type TestDatabase } from "./test-database";

// Implementation Plan v1.0 step A acceptance: the public browser credential cannot modify
// private tables, and the runtime role has only the grants step A needs (TD v0.4 §1, TD v0.6 A).

const PERMISSION_DENIED = "42501";
const denied = { code: PERMISSION_DENIED };

const publicKey = () => Buffer.concat([Buffer.from([0x02]), randomBytes(32)]);

let database: TestDatabase;

beforeAll(async () => {
  database = await createTestDatabase();
});

afterAll(async () => {
  await database?.drop();
});

async function ownerCreatesAccount(): Promise<string> {
  const [row] = await database.owner<[{ id: string }]>`
    insert into app_private.accounts (public_key) values (${publicKey()}) returning id
  `;
  return row.id;
}

describe("migrations", () => {
  it("re-running applies nothing", async () => {
    await expect(migrate(database.owner)).resolves.toEqual([]);
  });

  it("refuses to run when an applied migration was changed", async () => {
    const [original] = await database.owner<[{ checksum: string }]>`
      select checksum from app_private.schema_migrations where version = '0001_foundation'
    `;
    await database.owner`
      update app_private.schema_migrations set checksum = 'tampered' where version = '0001_foundation'
    `;
    try {
      await expect(migrate(database.owner)).rejects.toThrow(/modified after it was applied/);
    } finally {
      await database.owner`
        update app_private.schema_migrations set checksum = ${original.checksum}
        where version = '0001_foundation'
      `;
    }
  });

  it("refuses to run when an applied migration file is missing", async () => {
    await database.owner`
      insert into app_private.schema_migrations (version, checksum) values ('0000_removed', 'x')
    `;
    try {
      await expect(migrate(database.owner)).rejects.toThrow(/missing from .*0000_removed/);
    } finally {
      await database.owner`delete from app_private.schema_migrations where version = '0000_removed'`;
    }
  });

  it("seeds the approved initial settings", async () => {
    const rows = await database.owner<{ key: string; value: unknown }[]>`
      select key, value from app_private.app_settings order by key
    `;
    expect(rows.map((row) => [row.key, row.value])).toEqual([
      ["appreciation_limit_per_post", 1],
      ["post_point_limit", 30],
    ]);
  });
});

describe("runtime role app_runtime", () => {
  it("has no elevated attributes and no role memberships", async () => {
    const [role] = await database.owner<[Record<string, boolean>]>`
      select rolsuper, rolcreaterole, rolcreatedb, rolbypassrls, rolreplication, rolinherit
      from pg_roles where rolname = 'app_runtime'
    `;
    expect(role).toEqual({
      rolsuper: false,
      rolcreaterole: false,
      rolcreatedb: false,
      rolbypassrls: false,
      rolreplication: false,
      rolinherit: false,
    });
    const memberships = await database.owner`
      select 1 from pg_auth_members m join pg_roles r on r.oid = m.member where r.rolname = 'app_runtime'
    `;
    expect(memberships).toHaveLength(0);
  });

  it("cannot run DDL in the private or public schema", async () => {
    await expect(database.runtime.unsafe("create table app_private.x (id int)")).rejects.toMatchObject(denied);
    await expect(database.runtime.unsafe("create table public.x (id int)")).rejects.toMatchObject(denied);
    await expect(
      database.runtime.unsafe("alter table app_private.accounts add column email text"),
    ).rejects.toMatchObject(denied);
  });

  it("cannot create roles, create accounts or grant itself admin", async () => {
    await expect(database.runtime.unsafe("create role intruder")).rejects.toMatchObject(denied);
    await expect(
      database.runtime`insert into app_private.accounts (public_key, role) values (${publicKey()}, 'admin')`,
    ).rejects.toMatchObject(denied);
    const accountId = await ownerCreatesAccount();
    await expect(
      database.runtime`update app_private.accounts set role = 'admin' where id = ${accountId}`,
    ).rejects.toMatchObject(denied);
  });

  it("can only read sessions; it cannot create, extend or un-revoke them", async () => {
    const accountId = await ownerCreatesAccount();
    await expect(
      database.runtime`
        insert into app_private.sessions (account_id, token_hash, expires_at)
        values (${accountId}, ${randomBytes(32)}, now() + interval '1 year')
      `,
    ).rejects.toMatchObject(denied);
    await expect(
      database.runtime`update app_private.sessions set expires_at = now() + interval '1 year'`,
    ).rejects.toMatchObject(denied);
    await expect(database.runtime`update app_private.sessions set revoked_at = null`).rejects.toMatchObject(denied);
  });

  it("cannot read settings or migration bookkeeping, or delete accounts", async () => {
    await expect(database.runtime`select * from app_private.app_settings`).rejects.toMatchObject(denied);
    await expect(database.runtime`select * from app_private.schema_migrations`).rejects.toMatchObject(denied);
    await expect(database.runtime`delete from app_private.accounts`).rejects.toMatchObject(denied);
  });
});

describe("Supabase API roles (pre-granted before migrating)", () => {
  it.each(["anon", "authenticated", "service_role"])("%s loses all access to the private schema", async (role) => {
    const [privilege] = await database.owner<[{ usage: boolean; accounts: boolean; sessions: boolean }]>`
      select
        has_schema_privilege(${role}, 'app_private', 'USAGE') as usage,
        has_table_privilege(${role}, 'app_private.accounts', 'SELECT,INSERT,UPDATE,DELETE') as accounts,
        has_table_privilege(${role}, 'app_private.sessions', 'SELECT,INSERT,UPDATE,DELETE') as sessions
    `;
    expect(privilege).toEqual({ usage: false, accounts: false, sessions: false });

    await expect(
      database.owner.begin(async (tx) => {
        await tx.unsafe(`set local role ${role}`);
        await tx.unsafe("insert into app_private.accounts (public_key) values ('\\x00')");
      }),
    ).rejects.toMatchObject(denied);
  });

  it("tables created by later migrations do not inherit grants for the API roles", async () => {
    await database.owner.unsafe("create table app_private.later_feature (id int)");
    try {
      const rows = await database.owner<{ role: string; granted: boolean }[]>`
        select r as role, has_table_privilege(r, 'app_private.later_feature', 'SELECT,INSERT,UPDATE,DELETE') as granted
        from unnest(array['anon', 'authenticated', 'service_role']) r
      `;
      expect(rows.filter((row) => row.granted)).toEqual([]);
    } finally {
      await database.owner.unsafe("drop table app_private.later_feature");
    }
  });
});

describe("constraints", () => {
  it("rejects roles outside the approved list and malformed keys", async () => {
    await expect(
      database.owner`insert into app_private.accounts (public_key, role) values (${publicKey()}, 'moderator')`,
    ).rejects.toMatchObject({ code: "23514" });
    await expect(
      database.owner`insert into app_private.accounts (public_key) values (${randomBytes(32)})`,
    ).rejects.toMatchObject({ code: "23514" });
  });
});
