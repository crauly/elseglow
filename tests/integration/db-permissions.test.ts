import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migrate } from "../../db/migrate";
import { createTestDatabase, type TestDatabase } from "./test-database";

// Implementation Plan v1.0 step A acceptance: the public browser credential cannot modify
// private tables, and the runtime role has only the grants the app needs (TD v0.4 §1, TD v0.6 A).

const PERMISSION_DENIED = "42501";

const publicKey = () => Buffer.concat([Buffer.from([0x02]), randomBytes(32)]);

let database: TestDatabase;

beforeAll(async () => {
  database = await createTestDatabase();
});

afterAll(async () => {
  await database?.drop();
});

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

  it("seeds the approved initial settings", async () => {
    const rows = await database.runtime<{ key: string; value: unknown }[]>`
      select key, value from app_private.app_settings order by key
    `;
    expect(rows.map((row) => [row.key, row.value])).toEqual([
      ["appreciation_limit_per_post", 1],
      ["post_point_limit", 30],
    ]);
  });
});

describe("runtime role app_runtime", () => {
  it("has no elevated attributes", async () => {
    const [role] = await database.owner<
      [{ rolsuper: boolean; rolcreaterole: boolean; rolcreatedb: boolean; rolbypassrls: boolean }]
    >`
      select rolsuper, rolcreaterole, rolcreatedb, rolbypassrls from pg_roles where rolname = 'app_runtime'
    `;
    expect(role).toEqual({ rolsuper: false, rolcreaterole: false, rolcreatedb: false, rolbypassrls: false });
  });

  it("cannot run DDL in the private or public schema", async () => {
    await expect(database.runtime.unsafe("create table app_private.x (id int)")).rejects.toMatchObject({
      code: PERMISSION_DENIED,
    });
    await expect(database.runtime.unsafe("create table public.x (id int)")).rejects.toMatchObject({
      code: PERMISSION_DENIED,
    });
    await expect(
      database.runtime.unsafe("alter table app_private.accounts add column email text"),
    ).rejects.toMatchObject({ code: "42501" });
  });

  it("cannot create roles or change account roles", async () => {
    await expect(database.runtime.unsafe("create role intruder")).rejects.toMatchObject({
      code: PERMISSION_DENIED,
    });
    const [account] = await database.runtime<[{ id: string }]>`
      insert into app_private.accounts (public_key) values (${publicKey()}) returning id
    `;
    await expect(
      database.runtime`update app_private.accounts set role = 'admin' where id = ${account.id}`,
    ).rejects.toMatchObject({ code: PERMISSION_DENIED });
  });

  it("cannot read migration bookkeeping or delete accounts", async () => {
    await expect(database.runtime`select * from app_private.schema_migrations`).rejects.toMatchObject({
      code: PERMISSION_DENIED,
    });
    await expect(database.runtime`delete from app_private.accounts`).rejects.toMatchObject({
      code: PERMISSION_DENIED,
    });
  });

  it("cannot rewrite a session other than revoking it", async () => {
    await expect(
      database.runtime`update app_private.sessions set expires_at = now() + interval '1 year'`,
    ).rejects.toMatchObject({ code: PERMISSION_DENIED });
  });
});

describe("Supabase API roles", () => {
  it.each(["anon", "authenticated"])("%s has no access to the private schema", async (role) => {
    const [privilege] = await database.owner<[{ usage: boolean }]>`
      select has_schema_privilege(${role}, 'app_private', 'USAGE') as usage
    `;
    expect(privilege.usage).toBe(false);

    await expect(
      database.owner.begin(async (tx) => {
        await tx.unsafe(`set local role ${role}`);
        await tx.unsafe("insert into app_private.accounts (public_key) values ('\\x00')");
      }),
    ).rejects.toMatchObject({ code: PERMISSION_DENIED });
  });
});

describe("constraints", () => {
  it("rejects roles outside the approved list and malformed keys", async () => {
    await expect(
      database.owner`insert into app_private.accounts (public_key, role) values (${publicKey()}, 'moderator')`,
    ).rejects.toMatchObject({ code: "23514" });
    await expect(
      database.runtime`insert into app_private.accounts (public_key) values (${randomBytes(32)})`,
    ).rejects.toMatchObject({ code: "23514" });
  });
});
