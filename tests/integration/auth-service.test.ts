import { createHash } from "node:crypto";
import { secp256k1 } from "@noble/curves/secp256k1.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { hashSessionToken } from "@/server/auth/session-token";
import { issueChallenge, verifyChallenge, type IssuedChallenge } from "@/server/services/auth";
import { resolveActor } from "@/server/services/authorization";
import { toBase64Url } from "@/shared/auth/encoding";
import { generateKeyPair, type KeyPair } from "@/shared/auth/keys";
import { signAuthMessage, type AuthPurpose } from "@/shared/auth/signing";
import { createTestDatabase, type TestDatabase } from "./test-database";

// TD v0.3 §2, §4 and the step B acceptance: challenges are single-use and bound to key, purpose,
// origin and expiry; sign-up and sign-in are atomic; only the token hash is stored.

const ORIGIN = "https://elseglow.example";
let database: TestDatabase;

beforeAll(async () => {
  database = await createTestDatabase();
});

afterAll(async () => {
  await database?.drop();
});

async function issue(keys: KeyPair, purpose: AuthPurpose): Promise<IssuedChallenge> {
  const result = await issueChallenge(database.runtime, { purpose, publicKey: keys.publicKey });
  if (!result.ok) throw new Error(result.error.code);
  return result.value;
}

function sign(keys: KeyPair, challenge: IssuedChallenge, purpose: AuthPurpose, origin = ORIGIN): Uint8Array {
  return signAuthMessage(keys.secretKey, {
    origin,
    purpose,
    challengeId: challenge.challengeId,
    nonce: challenge.nonce,
    expiresAtMs: challenge.expiresAtMs,
  });
}

function verify(keys: KeyPair, challenge: IssuedChallenge, signature: Uint8Array, nonce = challenge.nonce) {
  return verifyChallenge(
    database.runtime,
    { challengeId: challenge.challengeId, nonce, publicKey: keys.publicKey, signature },
    ORIGIN,
  );
}

async function register(keys: KeyPair = generateKeyPair()) {
  const challenge = await issue(keys, "register");
  const result = await verify(keys, challenge, sign(keys, challenge, "register"));
  if (!result.ok) throw new Error(result.error.code);
  return { keys, ...result.value };
}

const count = async (table: string): Promise<number> => {
  const [row] = await database.owner.unsafe<[{ n: number }]>(`select count(*)::int as n from app_private.${table}`);
  return row.n;
};

describe("sign-up", () => {
  it("creates the account and a session whose token resolves to it", async () => {
    const accounts = await count("accounts");
    const { accountId, sessionToken, purpose, maxAgeSeconds } = await register();
    expect(purpose).toBe("register");
    expect(maxAgeSeconds).toBe(7 * 24 * 60 * 60);
    expect(await count("accounts")).toBe(accounts + 1);

    const actor = await resolveActor(database.runtime, sessionToken);
    expect(actor).toMatchObject({ kind: "account", accountId, role: "user" });
  });

  it("stores only hashes: the token and the nonce never reach the database", async () => {
    const keys = generateKeyPair();
    const challenge = await issue(keys, "register");
    const result = await verify(keys, challenge, sign(keys, challenge, "register"));
    if (!result.ok) throw new Error("expected success");

    const [session] = await database.owner<[{ token_hash: Buffer }]>`
      select token_hash from app_private.sessions where account_id = ${result.value.accountId}
    `;
    expect(session.token_hash.equals(hashSessionToken(result.value.sessionToken))).toBe(true);
    expect(session.token_hash.toString("base64url")).not.toBe(result.value.sessionToken);

    const [row] = await database.owner<[{ nonce_hash: Buffer }]>`
      select nonce_hash from app_private.auth_challenges where id = ${challenge.challengeId}
    `;
    expect(row.nonce_hash.equals(createHash("sha256").update(Buffer.from(challenge.nonce, "base64url")).digest())).toBe(true);
  });

  it("returns conflict when the key is already registered, and creates nothing", async () => {
    const { keys } = await register();
    const sessions = await count("sessions");
    const challenge = await issue(keys, "register");
    const result = await verify(keys, challenge, sign(keys, challenge, "register"));
    expect(result).toEqual({ ok: false, error: { code: "conflict" } });
    expect(await count("sessions")).toBe(sessions);
  });
});

describe("sign-in", () => {
  it("signs in an existing account with a fresh challenge and keeps the same account id", async () => {
    const { keys, accountId } = await register();
    const challenge = await issue(keys, "login");
    const result = await verify(keys, challenge, sign(keys, challenge, "login"));
    expect(result.ok && result.value.accountId).toBe(accountId);
    expect(result.ok && result.value.purpose).toBe("login");
  });

  it("does not sign in or create an account for an unknown key", async () => {
    const keys = generateKeyPair();
    const accounts = await count("accounts");
    const challenge = await issue(keys, "login");
    const result = await verify(keys, challenge, sign(keys, challenge, "login"));
    expect(result).toEqual({ ok: false, error: { code: "unauthenticated" } });
    expect(await count("accounts")).toBe(accounts);
  });
});

describe("challenge reuse and binding", () => {
  it("cannot be used twice, even with a valid signature", async () => {
    const { keys } = await register();
    const challenge = await issue(keys, "login");
    const signature = sign(keys, challenge, "login");
    expect((await verify(keys, challenge, signature)).ok).toBe(true);

    const sessions = await count("sessions");
    expect(await verify(keys, challenge, signature)).toEqual({ ok: false, error: { code: "unauthenticated" } });
    expect(await count("sessions")).toBe(sessions);
  });

  it("is spent by a failed attempt, so a later valid signature does not work either", async () => {
    const { keys } = await register();
    const challenge = await issue(keys, "login");
    const attacker = generateKeyPair();
    expect((await verify(keys, challenge, sign(attacker, challenge, "login"))).ok).toBe(false);
    expect((await verify(keys, challenge, sign(keys, challenge, "login"))).ok).toBe(false);
  });

  it("cannot be used after it expired", async () => {
    const { keys } = await register();
    const challenge = await issue(keys, "login");
    await database.owner`
      update app_private.auth_challenges
      set created_at = now() - interval '10 minutes', expires_at = now() - interval '5 minutes'
      where id = ${challenge.challengeId}
    `;
    expect(await verify(keys, challenge, sign(keys, challenge, "login"))).toEqual({
      ok: false,
      error: { code: "unauthenticated" },
    });
  });

  it("cannot be turned into another purpose: the purpose is the stored one", async () => {
    const keys = generateKeyPair();
    const loginChallenge = await issue(keys, "login");
    const accounts = await count("accounts");
    // Signed as a register request, but the challenge was issued for login.
    expect((await verify(keys, loginChallenge, sign(keys, loginChallenge, "register"))).ok).toBe(false);
    expect(await count("accounts")).toBe(accounts);
  });

  it("is bound to the key it was issued for", async () => {
    const owner = generateKeyPair();
    const other = generateKeyPair();
    const challenge = await issue(owner, "register");
    expect((await verify(other, challenge, sign(other, challenge, "register"))).ok).toBe(false);
  });

  it("is bound to the server origin", async () => {
    const keys = generateKeyPair();
    const challenge = await issue(keys, "register");
    const result = await verify(keys, challenge, sign(keys, challenge, "register", "https://phishing.example"));
    expect(result.ok).toBe(false);
  });

  it("rejects the high-S form of a valid signature", async () => {
    const keys = generateKeyPair();
    const challenge = await issue(keys, "register");
    const signature = sign(keys, challenge, "register");
    const parsed = secp256k1.Signature.fromBytes(signature, "compact");
    const highS = new secp256k1.Signature(parsed.r, secp256k1.Point.CURVE().n - parsed.s).toBytes("compact");
    expect((await verify(keys, challenge, highS)).ok).toBe(false);
  });

  it("rejects a wrong nonce and a malformed nonce", async () => {
    const keys = generateKeyPair();
    const challenge = await issue(keys, "register");
    const wrong = toBase64Url(new Uint8Array(32).fill(1));
    expect((await verify(keys, challenge, sign(keys, challenge, "register"), wrong)).ok).toBe(false);

    const fresh = await issue(keys, "register");
    expect(await verify(keys, fresh, sign(keys, fresh, "register"), "not-base64url!")).toEqual({
      ok: false,
      error: { code: "validation_failed" },
    });
  });

  it("lets exactly one of many concurrent attempts through", async () => {
    const keys = generateKeyPair();
    const accounts = await count("accounts");
    const challenge = await issue(keys, "register");
    const signature = sign(keys, challenge, "register");
    const results = await Promise.all(Array.from({ length: 6 }, () => verify(keys, challenge, signature)));
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(await count("accounts")).toBe(accounts + 1);
  });

  it("lets exactly one of many concurrent sign-ins with one challenge create a session", async () => {
    const { keys } = await register();
    const sessions = await count("sessions");
    const challenge = await issue(keys, "login");
    const signature = sign(keys, challenge, "login");
    const results = await Promise.all(Array.from({ length: 6 }, () => verify(keys, challenge, signature)));
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(await count("sessions")).toBe(sessions + 1);
  });

  it("registers a key only once when two sign-ups race with separate challenges", async () => {
    const keys = generateKeyPair();
    const [a, b] = await Promise.all([issue(keys, "register"), issue(keys, "register")]);
    const results = await Promise.all([
      verify(keys, a, sign(keys, a, "register")),
      verify(keys, b, sign(keys, b, "register")),
    ]);
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(results.filter((result) => !result.ok && result.error.code === "conflict")).toHaveLength(1);
  });
});

describe("rate limit on outstanding challenges", () => {
  it("allows five open challenges per key, then limits that key only", async () => {
    const keys = generateKeyPair();
    for (let i = 0; i < 5; i += 1) await issue(keys, "login");
    expect(await issueChallenge(database.runtime, { purpose: "login", publicKey: keys.publicKey })).toEqual({
      ok: false,
      error: { code: "rate_limited" },
    });
    await issue(generateKeyPair(), "login");
  });

  it("frees a slot when a challenge is spent", async () => {
    const keys = generateKeyPair();
    const first = await issue(keys, "login");
    for (let i = 0; i < 4; i += 1) await issue(keys, "login");
    await verify(keys, first, sign(keys, first, "login"));
    expect((await issueChallenge(database.runtime, { purpose: "login", publicKey: keys.publicKey })).ok).toBe(true);
  });

  it("prunes long-expired challenges", async () => {
    const keys = generateKeyPair();
    const old = await issue(keys, "login");
    await database.owner`
      update app_private.auth_challenges
      set created_at = now() - interval '3 days', expires_at = now() - interval '3 days' + interval '5 minutes'
      where id = ${old.challengeId}
    `;
    await issue(generateKeyPair(), "login");
    const rows = await database.owner`select 1 from app_private.auth_challenges where id = ${old.challengeId}`;
    expect(rows).toHaveLength(0);
  });
});
