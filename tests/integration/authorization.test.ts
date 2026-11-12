import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { generateSessionToken, hashSessionToken } from "@/server/auth/session-token";
import { requireAccount, requireAdmin, resolveActor } from "@/server/services/authorization";
import { createTestDatabase, type TestDatabase } from "./test-database";

// The shared authorization path against the real schema, connected as app_runtime (TD v0.3 §4, TD v0.4 §2).

let database: TestDatabase;

beforeAll(async () => {
  database = await createTestDatabase();
});

afterAll(async () => {
  await database?.drop();
});

async function createAccount(): Promise<string> {
  const key = Buffer.concat([Buffer.from([0x03]), randomBytes(32)]);
  const [row] = await database.runtime<[{ id: string }]>`
    insert into app_private.accounts (public_key) values (${key}) returning id
  `;
  return row.id;
}

async function createSession(accountId: string, expiresAt: Date): Promise<string> {
  const token = generateSessionToken();
  await database.runtime`
    insert into app_private.sessions (account_id, token_hash, expires_at)
    values (${accountId}, ${hashSessionToken(token)}, ${expiresAt}::timestamptz)
  `;
  return token;
}

const inOneHour = () => new Date(Date.now() + 60 * 60 * 1000);

describe("resolveActor", () => {
  it("resolves a valid session to its account with the role stored in the database", async () => {
    const accountId = await createAccount();
    const token = await createSession(accountId, inOneHour());

    const actor = await resolveActor(database.runtime, token);

    expect(actor).toMatchObject({ kind: "account", accountId, role: "user" });
    expect(requireAccount(actor).ok).toBe(true);
    expect(requireAdmin(actor)).toEqual({ ok: false, error: { code: "forbidden" } });
  });

  it("grants admin only after the operator changes the role in the database", async () => {
    const accountId = await createAccount();
    const token = await createSession(accountId, inOneHour());
    expect(requireAdmin(await resolveActor(database.runtime, token)).ok).toBe(false);

    // Operator path (TD v0.6 B); the runtime role cannot do this, see db-permissions.test.ts.
    await database.owner`update app_private.accounts set role = 'admin' where id = ${accountId}`;

    expect(requireAdmin(await resolveActor(database.runtime, token)).ok).toBe(true);
  });

  it("treats expired, revoked and unknown sessions as anonymous", async () => {
    const accountId = await createAccount();

    const expired = await createSession(accountId, new Date(Date.now() + 1000));
    expect(await resolveActor(database.runtime, expired, new Date(Date.now() + 2000))).toEqual({
      kind: "anonymous",
    });

    const revoked = await createSession(accountId, inOneHour());
    await database.runtime`
      update app_private.sessions set revoked_at = now() where token_hash = ${hashSessionToken(revoked)}
    `;
    expect(await resolveActor(database.runtime, revoked)).toEqual({ kind: "anonymous" });

    expect(await resolveActor(database.runtime, generateSessionToken())).toEqual({ kind: "anonymous" });
  });

  it("stores only the token hash", async () => {
    const accountId = await createAccount();
    const token = await createSession(accountId, inOneHour());
    const rows = await database.owner<{ token_hash: Buffer }[]>`
      select token_hash from app_private.sessions where account_id = ${accountId}
    `;
    expect(rows).toHaveLength(1);
    expect(rows[0]?.token_hash.equals(hashSessionToken(token))).toBe(true);
    expect(rows[0]?.token_hash.toString("utf8")).not.toContain(token);
  });
});
