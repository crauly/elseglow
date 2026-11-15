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

  it("can create an account with a public key only; it cannot set or change the role", async () => {
    const [created] = await database.runtime<[{ id: string; role: string }]>`
      insert into app_private.accounts (public_key) values (${publicKey()}) returning id, role
    `;
    expect(created.role).toBe("user");
    await expect(database.runtime.unsafe("create role intruder")).rejects.toMatchObject(denied);
    await expect(
      database.runtime`insert into app_private.accounts (public_key, role) values (${publicKey()}, 'admin')`,
    ).rejects.toMatchObject(denied);
    await expect(
      database.runtime`update app_private.accounts set role = 'admin' where id = ${created.id}`,
    ).rejects.toMatchObject(denied);
    await expect(
      database.runtime`update app_private.accounts set public_key = ${publicKey()} where id = ${created.id}`,
    ).rejects.toMatchObject(denied);
  });

  it("can create sessions of at most 7 days and revoke them, but not extend or un-revoke them", async () => {
    const accountId = await ownerCreatesAccount();
    const insertSession = (interval: string) => database.runtime.unsafe(
      `insert into app_private.sessions (account_id, token_hash, expires_at)
       values ('${accountId}', $1, now() + interval '${interval}') returning id`,
      [randomBytes(32)],
    );
    await expect(insertSession("8 days")).rejects.toMatchObject({ code: "23514" });
    const [session] = await insertSession("7 days");
    await expect(
      database.runtime`update app_private.sessions set expires_at = now() + interval '1 hour' where id = ${session.id}`,
    ).rejects.toMatchObject(denied);
    await database.runtime`update app_private.sessions set revoked_at = now() where id = ${session.id}`;
    await expect(
      database.runtime`update app_private.sessions set revoked_at = null where id = ${session.id}`,
    ).rejects.toMatchObject({ code: "23514" });
    await expect(
      database.owner`update app_private.sessions set revoked_at = null where id = ${session.id}`,
    ).rejects.toMatchObject({ code: "23514" });
  });

  it("measures the 7-day session cap in hours, so a DST time zone cannot make a full-length session fail", async () => {
    const accountId = await ownerCreatesAccount();
    await database.owner.begin(async (tx) => {
      await tx.unsafe("set local timezone = 'America/New_York'");
      // Created before the 2026-03-08 spring-forward: 168 hours later is 167 "calendar" hours of wall clock.
      const [row] = await tx<[{ id: string }]>`
        insert into app_private.sessions (account_id, token_hash, created_at, expires_at)
        values (${accountId}, ${randomBytes(32)}, '2026-03-04 12:00:00-05'::timestamptz,
                '2026-03-04 12:00:00-05'::timestamptz + interval '168 hours')
        returning id
      `;
      expect(row.id).toBeTruthy();
    });
  });

  it("can consume a challenge but never un-consume it, and cannot rewrite other challenge columns", async () => {
    const [row] = await database.runtime<[{ id: string }]>`
      insert into app_private.auth_challenges (public_key_fingerprint, nonce_hash, purpose, expires_at)
      values (${randomBytes(32)}, ${randomBytes(32)}, 'login', now() + interval '5 minutes') returning id
    `;
    await database.runtime`update app_private.auth_challenges set consumed_at = now() where id = ${row.id}`;
    await expect(
      database.runtime`update app_private.auth_challenges set consumed_at = null where id = ${row.id}`,
    ).rejects.toMatchObject({ code: "23514" });
    await expect(
      database.runtime`update app_private.auth_challenges set expires_at = now() + interval '1 minute' where id = ${row.id}`,
    ).rejects.toMatchObject(denied);
    await expect(
      database.runtime`insert into app_private.auth_challenges (public_key_fingerprint, nonce_hash, purpose, expires_at)
        values (${randomBytes(32)}, ${randomBytes(32)}, 'login', now() + interval '10 minutes')`,
    ).rejects.toMatchObject({ code: "23514" });
  });

  it("can read and update setting values (admin service, step E) but not add or remove keys; cannot read migration bookkeeping or delete accounts or sessions", async () => {
    await expect(database.runtime`select key from app_private.app_settings`).resolves.toHaveLength(2);
    await expect(
      database.runtime`insert into app_private.app_settings (key, value) values ('x', '1'::jsonb)`,
    ).rejects.toMatchObject(denied);
    await expect(database.runtime`delete from app_private.app_settings`).rejects.toMatchObject(denied);
    await expect(database.runtime`update app_private.app_settings set key = 'renamed'`).rejects.toMatchObject(denied);
    await expect(database.runtime`select * from app_private.schema_migrations`).rejects.toMatchObject(denied);
    await expect(database.runtime`delete from app_private.accounts`).rejects.toMatchObject(denied);
    await expect(database.runtime`delete from app_private.sessions`).rejects.toMatchObject(denied);
  });
});

describe("runtime role on display translations (step F)", () => {
  it("can read, add and erase translations but not rewrite or truncate them", async () => {
    const rows = await database.owner<{ privilege: string; granted: boolean }[]>`
      select privilege, has_table_privilege('app_runtime', 'app_private.post_translations', privilege) as granted
      from unnest(array['SELECT', 'INSERT', 'DELETE', 'UPDATE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) as privilege
    `;
    expect(Object.fromEntries(rows.map((row) => [row.privilege, row.granted]))).toEqual({
      SELECT: true,
      INSERT: true,
      DELETE: true,
      UPDATE: false,
      TRUNCATE: false,
      REFERENCES: false,
      TRIGGER: false,
    });
  });
});

describe("runtime role on shiori backgrounds (ADR-004 5.3, SB-12)", () => {
  it("can read, add and delete rows and switch only `enabled`", async () => {
    const table = await database.owner<{ privilege: string; granted: boolean }[]>`
      select privilege, has_table_privilege('app_runtime', 'app_private.shiori_backgrounds', privilege) as granted
      from unnest(array['SELECT', 'INSERT', 'DELETE', 'UPDATE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) as privilege
    `;
    expect(Object.fromEntries(table.map((row) => [row.privilege, row.granted]))).toEqual({
      SELECT: true,
      INSERT: true,
      DELETE: true,
      UPDATE: false,
      TRUNCATE: false,
      REFERENCES: false,
      TRIGGER: false,
    });
    const columns = await database.owner<{ column: string; granted: boolean }[]>`
      select attname as column, has_column_privilege('app_runtime', 'app_private.shiori_backgrounds', attname, 'UPDATE') as granted
      from pg_attribute where attrelid = 'app_private.shiori_backgrounds'::regclass and attnum > 0 and not attisdropped order by attname
    `;
    expect(columns.filter((row) => row.granted).map((row) => row.column)).toEqual(["enabled"]);
    const accountId = await ownerCreatesAccount();
    const [row] = await database.runtime<[{ id: string }]>`
      insert into app_private.shiori_backgrounds (image, width, height, sha256, created_by)
      values (${Buffer.from("x")}, 1, 1, ${"a".repeat(64)}, ${accountId}) returning id
    `;
    await database.runtime`update app_private.shiori_backgrounds set enabled = true where id = ${row.id}`;
    await expect(database.runtime`update app_private.shiori_backgrounds set image = ${Buffer.from("y")} where id = ${row.id}`).rejects.toMatchObject(denied);
    await expect(database.runtime`truncate app_private.shiori_backgrounds`).rejects.toMatchObject(denied);
    await database.runtime`delete from app_private.shiori_backgrounds where id = ${row.id}`;
  });
  it("enforces the stored image's invariants", async () => {
    const accountId = await ownerCreatesAccount();
    const insert = (size: number, sha: string, width = 1) =>
      database.owner`insert into app_private.shiori_backgrounds (image, width, height, sha256, created_by)
        values (${Buffer.alloc(size, 1)}, ${width}, 1, ${sha}, ${accountId})`;
    await expect(insert(1024 * 1024 + 1, "b".repeat(64))).rejects.toMatchObject({ code: "23514" });
    await expect(insert(1, "not-a-hash")).rejects.toMatchObject({ code: "23514" });
    await expect(insert(1, "c".repeat(64), 1921)).rejects.toMatchObject({ code: "23514" });
    await insert(1, "d".repeat(64));
    await expect(insert(1, "d".repeat(64))).rejects.toMatchObject({ code: "23505" });
    await database.owner`delete from app_private.shiori_backgrounds`;
  });
});

describe("Supabase API roles (pre-granted before migrating)", () => {
  it.each(["anon", "authenticated", "service_role"])("%s loses all access to the private schema", async (role) => {
    const [privilege] = await database.owner<[{ usage: boolean; accounts: boolean; sessions: boolean; challenges: boolean }]>`
      select
        has_schema_privilege(${role}, 'app_private', 'USAGE') as usage,
        has_table_privilege(${role}, 'app_private.accounts', 'SELECT,INSERT,UPDATE,DELETE') as accounts,
        has_table_privilege(${role}, 'app_private.sessions', 'SELECT,INSERT,UPDATE,DELETE') as sessions,
        has_table_privilege(${role}, 'app_private.auth_challenges', 'SELECT,INSERT,UPDATE,DELETE') as challenges
    `;
    expect(privilege).toEqual({ usage: false, accounts: false, sessions: false, challenges: false });

    await expect(
      database.owner.begin(async (tx) => {
        await tx.unsafe(`set local role ${role}`);
        await tx.unsafe("insert into app_private.accounts (public_key) values ('\\x00')");
      }),
    ).rejects.toMatchObject(denied);
  });

  // Default privileges set globally or by other roles are not removable per schema, so a table
  // created without the sealing statements would inherit API grants. Every migration therefore
  // seals what it creates; tests/integration/shared-database.test.ts checks all app_private
  // objects after the migrations.
  it("a table created outside the migrations would inherit the global default grants (why migrations seal)", async () => {
    await database.owner.unsafe("create table app_private.later_feature (id int)");
    try {
      const [row] = await database.owner<[{ granted: boolean }]>`
        select has_table_privilege('anon', 'app_private.later_feature', 'SELECT') as granted
      `;
      expect(row.granted).toBe(true);
      // Without schema USAGE the grant is still unreachable.
      expect((await database.owner<[{ usage: boolean }]>`select has_schema_privilege('anon', 'app_private', 'USAGE') as usage`)[0].usage).toBe(false);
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
