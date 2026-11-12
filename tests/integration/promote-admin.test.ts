import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { promoteAdmin, PromotionError } from "../../db/promote-admin";
import { requireAdmin, resolveActor } from "@/server/services/authorization";
import { generateKeyPair } from "@/shared/auth/keys";
import { toBase64Url } from "@/shared/auth/encoding";
import { issueChallenge, verifyChallenge } from "@/server/services/auth";
import { signAuthMessage } from "@/shared/auth/signing";
import { createTestDatabase, type TestDatabase } from "./test-database";

// TD v0.6 B: the first admin is a normally registered account, promoted once by the operator
// through the database path after an exact key match; nothing else can grant admin.

const ORIGIN = "https://elseglow.example";
let database: TestDatabase;

beforeAll(async () => {
  database = await createTestDatabase();
});

afterAll(async () => {
  await database?.drop();
});

async function registerAccount() {
  const keys = generateKeyPair();
  const issued = await issueChallenge(database.runtime, { purpose: "register", publicKey: keys.publicKey });
  if (!issued.ok) throw new Error("challenge");
  const signature = signAuthMessage(keys.secretKey, {
    origin: ORIGIN,
    purpose: "register",
    challengeId: issued.value.challengeId,
    nonce: issued.value.nonce,
    expiresAtMs: issued.value.expiresAtMs,
  });
  const result = await verifyChallenge(
    database.runtime,
    { challengeId: issued.value.challengeId, nonce: issued.value.nonce, publicKey: keys.publicKey, signature },
    ORIGIN,
  );
  if (!result.ok) throw new Error("register");
  return { keys, ...result.value };
}

const roleOf = async (accountId: string) =>
  (await database.owner<[{ role: string }]>`select role from app_private.accounts where id = ${accountId}`)[0].role;

describe("promoteAdmin", () => {
  it("promotes exactly the account with that key; its session becomes an admin session", async () => {
    const admin = await registerAccount();
    const other = await registerAccount();
    expect(requireAdmin(await resolveActor(database.runtime, admin.sessionToken)).ok).toBe(false);

    const promoted = await promoteAdmin(database.owner, toBase64Url(admin.keys.publicKey));

    expect(promoted).toBe(admin.accountId);
    expect(await roleOf(admin.accountId)).toBe("admin");
    expect(await roleOf(other.accountId)).toBe("user");
    expect(requireAdmin(await resolveActor(database.runtime, admin.sessionToken)).ok).toBe(true);
    expect(requireAdmin(await resolveActor(database.runtime, other.sessionToken)).ok).toBe(false);
  });

  it("changes nothing when no account has the key", async () => {
    await registerAccount();
    const before = await database.owner`select id, role from app_private.accounts order by id`;
    await expect(promoteAdmin(database.owner, toBase64Url(generateKeyPair().publicKey))).rejects.toThrow(
      /exactly one account.*found 0/,
    );
    expect(await database.owner`select id, role from app_private.accounts order by id`).toEqual(before);
  });

  it.each(["", "AAAA", "not base64url!", "A".repeat(44)])("rejects the malformed argument %j", async (value) => {
    await expect(promoteAdmin(database.owner, value)).rejects.toBeInstanceOf(PromotionError);
  });

  it("is not available to the runtime role", async () => {
    const account = await registerAccount();
    await expect(promoteAdmin(database.runtime, toBase64Url(account.keys.publicKey))).rejects.toMatchObject({
      code: "42501",
    });
    expect(await roleOf(account.accountId)).toBe("user");
  });

  it("is repeatable without side effects for an account that is already admin", async () => {
    const admin = await registerAccount();
    const key = toBase64Url(admin.keys.publicKey);
    await promoteAdmin(database.owner, key);
    await expect(promoteAdmin(database.owner, key)).resolves.toBe(admin.accountId);
  });
});
