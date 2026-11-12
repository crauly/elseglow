import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { generateSessionToken, hashSessionToken } from "@/server/auth/session-token";
import { requireAccount, requireAdmin, resolveActor } from "@/server/services/authorization";
import { createTestDatabase, type TestDatabase } from "./test-database";

// The shared authorization path against the real schema, resolved as app_runtime (TD v0.3 §4, TD v0.4 §2).
// Accounts and sessions are set up with the owner connection: their creation belongs to step B.

let database: TestDatabase;

beforeAll(async () => {
  database = await createTestDatabase();
});

afterAll(async () => {
  await database?.drop();
});

async function createAccount(): Promise<string> {
  const key = Buffer.concat([Buffer.from([0x03]), randomBytes(32)]);
  const [row] = await database.owner<[{ id: string }]>`
    insert into app_private.accounts (public_key) values (${key}) returning id
  `;
  return row.id;
}

async function createSession(accountId: string, expiresAt: Date): Promise<string> {
  const token = generateSessionToken();
  await database.owner`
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
    await database.owner`
      update app_private.sessions set revoked_at = now() where token_hash = ${hashSessionToken(revoked)}
    `;
    expect(await resolveActor(database.runtime, revoked)).toEqual({ kind: "anonymous" });

    expect(await resolveActor(database.runtime, generateSessionToken())).toEqual({ kind: "anonymous" });
  });

});
