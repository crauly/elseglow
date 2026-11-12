import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { registerWithKey } from "@/client/auth/flow";
import { generateKeyPair } from "@/shared/auth/keys";
import { feedResponseSchema, ownPostsResponseSchema } from "@/shared/posts/api";
import { newDevice, TEST_ORIGIN, type Device, type Route } from "./http-device";
import { createTestDatabase, type TestDatabase } from "./test-database";

// Step C through the real Route Handlers: the public feed needs no login and exposes only public
// fields; posting, history and deletion need a session and stay with the owner.

let database: TestDatabase;
let routes: Route[];

beforeAll(async () => {
  database = await createTestDatabase();
  process.env.DATABASE_URL = database.runtimeUrl;
  process.env.APP_ORIGIN = TEST_ORIGIN;
  routes = [
    { method: "POST", path: "/api/auth/challenge", handler: (await import("@/app/api/auth/challenge/route")).POST },
    { method: "POST", path: "/api/auth/verify", handler: (await import("@/app/api/auth/verify/route")).POST },
    { method: "GET", path: "/api/feed", handler: (await import("@/app/api/feed/route")).GET },
    { method: "POST", path: "/api/posts", handler: (await import("@/app/api/posts/route")).POST },
    { method: "GET", path: "/api/posts/mine", handler: (await import("@/app/api/posts/mine/route")).GET },
    { method: "DELETE", path: "/api/posts/[id]", handler: (await import("@/app/api/posts/[id]/route")).DELETE },
  ] as Route[];
});

afterAll(async () => {
  const { db } = await import("@/server/db/client");
  await db().end();
  await database?.drop();
});

async function signedIn(): Promise<Device> {
  const device = newDevice(routes);
  const result = await registerWithKey(generateKeyPair(), { origin: TEST_ORIGIN, fetch: device.fetch });
  if (!result.ok) throw new Error(result.error);
  return device;
}

const json = (body: unknown) => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

async function post(device: Device, body: string, extra: Record<string, unknown> = {}) {
  return device.fetch("/api/posts", json({ body, language: "ja", requestKey: randomUUID(), ...extra }));
}

async function postId(device: Device, body: string): Promise<string> {
  const response = await post(device, body);
  expect(response.status).toBe(201);
  return ((await response.json()) as { post: { id: string } }).post.id;
}

describe("public feed", () => {
  it("needs no login and returns only id, body, language and background", async () => {
    const author = await signedIn();
    const id = await postId(author, "公開される言葉");
    await database.owner`update app_private.posts set status = 'published' where id = ${id}`;

    const anonymous = newDevice(routes);
    let found: unknown;
    for (let i = 0; i < 20 && !found; i += 1) {
      const response = await anonymous.fetch("/api/feed");
      expect(response.status).toBe(200);
      expect(response.headers.get("cache-control")).toBe("no-store");
      const body = feedResponseSchema.parse(await response.json());
      found = body.items.find((item) => item.id === id);
    }
    expect(found).toEqual({ id, body: "公開される言葉", language: "ja", backgroundId: expect.any(String) });
  });

  it("answers an empty feed with an empty list, not an error", async () => {
    await database.owner`update app_private.posts set status = 'unpublished' where status = 'published'`;
    const response = await newDevice(routes).fetch("/api/feed");
    expect(await response.json()).toEqual({ items: [] });
  });
});

describe("posting", () => {
  it("requires a session", async () => {
    const response = await post(newDevice(routes), "ログインせずに投稿");
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "unauthenticated" });
  });

  it("creates once and answers a retry with the same post (200)", async () => {
    const device = await signedIn();
    const request = { body: "再送しても一つ", language: "ja", requestKey: randomUUID(), backgroundId: "bg-sakura" };
    const first = await device.fetch("/api/posts", json(request));
    const retry = await device.fetch("/api/posts", json(request));
    expect([first.status, retry.status]).toEqual([201, 200]);
    const [a, b] = [(await first.json()) as { post: unknown }, (await retry.json()) as { post: unknown }];
    expect(a).toEqual(b);
    expect(a.post).toMatchObject({ status: "reviewing", backgroundId: "bg-sakura" });
  });

  it.each([
    ["status from the client", { status: "published" }],
    ["an owner id", { ownerId: randomUUID() }],
    ["an unknown background", { backgroundId: "bg-night" }],
    ["an unsupported language", { language: "es" }],
  ])("rejects %s", async (_label, extra) => {
    const device = await signedIn();
    const response = await post(device, "本文", extra);
    expect(response.status).toBe(422);
  });

  it("rejects a text over the point limit and a foreign Origin", async () => {
    const device = await signedIn();
    expect((await post(device, "あ".repeat(31))).status).toBe(422);
    const foreign = newDevice(routes, { origin: "https://evil.example" });
    for (const [name, value] of device.jar) foreign.jar.set(name, value);
    expect((await post(foreign, "別サイトから")).status).toBe(403);
  });
});

describe("owner history and deletion", () => {
  it("lists only my posts with time and status, and lets only me delete them", async () => {
    const me = await signedIn();
    const other = await signedIn();
    const mine = await postId(me, "私の投稿");
    await postId(other, "他の人の投稿");

    const history = ownPostsResponseSchema.parse(await (await me.fetch("/api/posts/mine")).json());
    expect(history.items.map((item) => item.id)).toEqual([mine]);
    expect(history.items[0]).toMatchObject({ status: "reviewing", createdAt: expect.any(String) });

    expect((await other.fetch(`/api/posts/${mine}`, { method: "DELETE" })).status).toBe(404);
    expect((await newDevice(routes).fetch(`/api/posts/${mine}`, { method: "DELETE" })).status).toBe(401);
    expect((await me.fetch(`/api/posts/not-a-uuid`, { method: "DELETE" })).status).toBe(404);

    expect((await me.fetch(`/api/posts/${mine}`, { method: "DELETE" })).status).toBe(204);
    const after = ownPostsResponseSchema.parse(await (await me.fetch("/api/posts/mine")).json());
    expect(after.items).toEqual([]);
  });

  it("requires a session for the history", async () => {
    expect((await newDevice(routes).fetch("/api/posts/mine")).status).toBe(401);
  });
});
