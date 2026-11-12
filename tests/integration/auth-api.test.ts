import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loginWithKey, logout, registerWithKey, restoreAndLogin, type AuthDeps } from "@/client/auth/flow";
import { encryptSecretKey } from "@/client/keys/backup";
import { SESSION_COOKIE_NAME } from "@/server/auth/session-token";
import { resolveActor } from "@/server/services/authorization";
import { toBase64Url } from "@/shared/auth/encoding";
import { generateKeyPair } from "@/shared/auth/keys";
import { createTestDatabase, type TestDatabase } from "./test-database";

// Step B acceptance through the real Route Handlers, the shared Origin check and the client flow:
// register on one device, restore on another, same account; logout revokes; no admin path.

const ORIGIN = "https://elseglow.example";
const PASSPHRASE = "a long enough passphrase";

let database: TestDatabase;
let handlers: Record<string, (request: NextRequest) => Promise<Response>>;

beforeAll(async () => {
  database = await createTestDatabase();
  process.env.DATABASE_URL = database.runtimeUrl;
  process.env.APP_ORIGIN = ORIGIN;
  handlers = {
    "/api/auth/challenge": (await import("@/app/api/auth/challenge/route")).POST,
    "/api/auth/verify": (await import("@/app/api/auth/verify/route")).POST,
    "/api/auth/logout": (await import("@/app/api/auth/logout/route")).POST,
  };
});

afterAll(async () => {
  const { db } = await import("@/server/db/client");
  await db().end();
  await database?.drop();
});

type Device = { deps: AuthDeps; jar: Map<string, string>; requests: string[]; setCookies: string[] };

/** A browser: sends cookies it was given, drops the ones that expire, and sends the Origin header. */
function newDevice(options: { origin?: string | null } = {}): Device {
  const jar = new Map<string, string>();
  const requests: string[] = [];
  const setCookies: string[] = [];
  const sendOrigin = options.origin === undefined ? ORIGIN : options.origin;
  const deps: AuthDeps = {
    origin: ORIGIN,
    fetch: async (input, init) => {
      const path = String(input);
      requests.push(path);
      const headers = new Headers(init?.headers);
      if (sendOrigin) headers.set("origin", sendOrigin);
      if (jar.size) headers.set("cookie", [...jar].map(([name, value]) => `${name}=${value}`).join("; "));
      const response = await handlers[path]!(
        new NextRequest(`${ORIGIN}${path}`, { method: init?.method, headers, body: init?.body as string }),
      );
      for (const cookie of response.headers.getSetCookie()) {
        setCookies.push(cookie);
        const [pair = ""] = cookie.split(";");
        const [name = "", ...value] = pair.split("=");
        if (/Max-Age=0/i.test(cookie)) jar.delete(name);
        else jar.set(name, value.join("="));
      }
      return response;
    },
  };
  return { deps, jar, requests, setCookies };
}

const accountOf = async (device: Device) => {
  const actor = await resolveActor(database.runtime, device.jar.get(SESSION_COOKIE_NAME));
  return actor.kind === "account" ? actor : null;
};

const accountCount = async () =>
  (await database.owner<[{ n: number }]>`select count(*)::int as n from app_private.accounts`)[0].n;

describe("register, restore on another device, log out", () => {
  it("gives the second device the same account after restoring the backup", async () => {
    const keys = generateKeyPair();
    const first = newDevice();
    expect((await registerWithKey(keys, first.deps)).ok).toBe(true);

    const cookie = first.setCookies[0] ?? "";
    expect(cookie).toContain(`${SESSION_COOKIE_NAME}=`);
    for (const attribute of ["HttpOnly", "Secure", "SameSite=lax", "Path=/"]) expect(cookie).toContain(attribute);
    expect(cookie).not.toMatch(/Domain=/i);
    const account = await accountOf(first);
    expect(account).toMatchObject({ role: "user" });

    const backup = await encryptSecretKey(keys.secretKey, PASSPHRASE);
    if (!backup.ok) throw new Error(backup.error);

    // "Another device": nothing but the backup file and the passphrase.
    const accountsBefore = await accountCount();
    const second = newDevice();
    const restored = await restoreAndLogin(JSON.parse(JSON.stringify(backup.value)), PASSPHRASE, second.deps);
    expect(restored.ok && restored.value.publicKey).toEqual(keys.publicKey);
    expect((await accountOf(second))?.accountId).toBe(account?.accountId);
    expect(await accountCount()).toBe(accountsBefore);
  });

  it("does not put the session token in any response body", async () => {
    const device = newDevice();
    const keys = generateKeyPair();
    let bodies = "";
    const inner = device.deps.fetch;
    device.deps.fetch = async (input, init) => {
      const response = await inner(input, init);
      bodies += await response.clone().text();
      return response;
    };
    await registerWithKey(keys, device.deps);
    const token = device.jar.get(SESSION_COOKIE_NAME) ?? "";
    expect(token).not.toBe("");
    expect(bodies).not.toContain(token);
    expect(bodies).not.toContain(toBase64Url(keys.secretKey));
  });

  it("never sends anything when the passphrase is wrong, and creates no account", async () => {
    const keys = generateKeyPair();
    const backup = await encryptSecretKey(keys.secretKey, PASSPHRASE);
    if (!backup.ok) throw new Error(backup.error);
    const accounts = await accountCount();
    const device = newDevice();
    expect(await restoreAndLogin(backup.value, "not the passphrase!", device.deps)).toEqual({
      ok: false,
      error: "decryption_failed",
    });
    expect(device.requests).toHaveLength(0);
    expect(await accountCount()).toBe(accounts);
  });

  it("does not register a restored key that has no account", async () => {
    const keys = generateKeyPair();
    const backup = await encryptSecretKey(keys.secretKey, PASSPHRASE);
    if (!backup.ok) throw new Error(backup.error);
    const accounts = await accountCount();
    const device = newDevice();
    expect(await restoreAndLogin(backup.value, PASSPHRASE, device.deps)).toEqual({
      ok: false,
      error: "unauthenticated",
    });
    expect(await accountCount()).toBe(accounts);
    expect(device.jar.size).toBe(0);
  });

  it("revokes the session on logout: the cookie is cleared and the old token is dead", async () => {
    const keys = generateKeyPair();
    const device = newDevice();
    await registerWithKey(keys, device.deps);
    const token = device.jar.get(SESSION_COOKIE_NAME);
    expect(await accountOf(device)).not.toBeNull();

    expect((await logout(device.deps)).ok).toBe(true);
    expect(device.jar.has(SESSION_COOKIE_NAME)).toBe(false);
    expect(await resolveActor(database.runtime, token)).toEqual({ kind: "anonymous" });

    // Logging out again without a session is harmless.
    expect((await logout(device.deps)).ok).toBe(true);
    // And the same key can sign in again, with a new session.
    expect((await loginWithKey(keys, device.deps)).ok).toBe(true);
    expect(device.jar.get(SESSION_COOKIE_NAME)).not.toBe(token);
  });
});

describe("request checks", () => {
  it.each([
    ["a foreign Origin", "https://evil.example"],
    ["no Origin", null],
  ])("rejects every auth endpoint with %s before touching the body", async (_label, origin) => {
    const device = newDevice({ origin });
    const accounts = await accountCount();
    for (const path of Object.keys(handlers)) {
      const response = await device.deps.fetch(path, { method: "POST", body: "{}" });
      expect(response.status).toBe(403);
      expect(await response.json()).toEqual({ error: "origin_rejected" });
    }
    expect(device.jar.size).toBe(0);
    expect(await accountCount()).toBe(accounts);
  });

  it.each([
    ["not JSON", "{"],
    ["an extra field such as role", JSON.stringify({ purpose: "register", publicKey: toBase64Url(generateKeyPair().publicKey), role: "admin" })],
    ["an uncompressed key", JSON.stringify({ purpose: "register", publicKey: "AAAA" })],
    ["an unknown purpose", JSON.stringify({ purpose: "admin", publicKey: toBase64Url(generateKeyPair().publicKey) })],
    ["an oversized body", JSON.stringify({ purpose: "login", publicKey: "x".repeat(10_000) })],
  ])("answers 422 for %s", async (_label, body) => {
    const response = await newDevice().deps.fetch("/api/auth/challenge", { method: "POST", body });
    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({ error: "validation_failed" });
  });

  it("answers 429 when a key has too many open challenges", async () => {
    const device = newDevice();
    const body = JSON.stringify({ purpose: "login", publicKey: toBase64Url(generateKeyPair().publicKey) });
    for (let i = 0; i < 5; i += 1) {
      expect((await device.deps.fetch("/api/auth/challenge", { method: "POST", body })).status).toBe(200);
    }
    const limited = await device.deps.fetch("/api/auth/challenge", { method: "POST", body });
    expect(limited.status).toBe(429);
    expect(await limited.json()).toEqual({ error: "rate_limited" });
  });

  it("never creates an admin through the auth API", async () => {
    await registerWithKey(generateKeyPair(), newDevice().deps);
    const admins = await database.owner`select 1 from app_private.accounts where role = 'admin'`;
    expect(admins).toHaveLength(0);
  });
});
