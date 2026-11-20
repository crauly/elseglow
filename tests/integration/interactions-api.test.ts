import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { registerWithKey } from "@/client/auth/flow";
import { generateKeyPair } from "@/shared/auth/keys";
import { adminQueueSchema, inboxResponseSchema } from "@/shared/interactions";
import { createPostResponseSchema } from "@/shared/posts/api";
import { newDevice, TEST_ORIGIN, type Device, type Route } from "./http-device";
import { createTestDatabase, type TestDatabase } from "./test-database";

// Step E through the Route Handlers: thank-yous and reports for signed-in readers, the inbox for
// the author only, and every admin endpoint refused to a regular account (TD v0.4 §4 test 1).

let database: TestDatabase;
let routes: Route[];

beforeAll(async () => {
  database = await createTestDatabase();
  process.env.DATABASE_URL = database.runtimeUrl;
  process.env.APP_ORIGIN = TEST_ORIGIN;
  process.env.MODERATION_PROVIDER = "local-fake";
  routes = [
    { method: "POST", path: "/api/auth/challenge", handler: (await import("@/app/api/auth/challenge/route")).POST },
    { method: "POST", path: "/api/auth/verify", handler: (await import("@/app/api/auth/verify/route")).POST },
    { method: "POST", path: "/api/posts", handler: (await import("@/app/api/posts/route")).POST },
    { method: "GET", path: "/api/posts/thanks", handler: (await import("@/app/api/posts/thanks/route")).GET },
    { method: "POST", path: "/api/posts/[id]/thanks", handler: (await import("@/app/api/posts/[id]/thanks/route")).POST },
    { method: "POST", path: "/api/posts/[id]/report", handler: (await import("@/app/api/posts/[id]/report/route")).POST },
    { method: "GET", path: "/api/admin/queue", handler: (await import("@/app/api/admin/queue/route")).GET },
    { method: "POST", path: "/api/admin/posts/[id]/decision", handler: (await import("@/app/api/admin/posts/[id]/decision/route")).POST },
    { method: "POST", path: "/api/admin/reports/[id]/resolution", handler: (await import("@/app/api/admin/reports/[id]/resolution/route")).POST },
    { method: "GET", path: "/api/admin/settings", handler: (await import("@/app/api/admin/settings/route")).GET },
    { method: "PUT", path: "/api/admin/settings", handler: (await import("@/app/api/admin/settings/route")).PUT },
    { method: "POST", path: "/api/admin/rules", handler: (await import("@/app/api/admin/rules/route")).POST },
  ] as Route[];
});

afterAll(async () => {
  delete process.env.MODERATION_PROVIDER;
  const { db } = await import("@/server/db/client");
  await db().end();
  await database?.drop();
});

async function signedIn(admin = false): Promise<Device> {
  const device = newDevice(routes);
  const keys = generateKeyPair();
  const result = await registerWithKey(keys, { origin: TEST_ORIGIN, fetch: device.fetch });
  if (!result.ok) throw new Error(result.error);
  if (admin) {
    await database.owner`update app_private.accounts set role = 'admin' where public_key = ${Buffer.from(keys.publicKey)}`;
  }
  return device;
}

const send = (device: Device, method: string, path: string, body?: unknown) =>
  device.fetch(path, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });

async function publish(author: Device, text: string) {
  const response = await send(author, "POST", "/api/posts", { body: text, language: "ja", requestKey: randomUUID() });
  return createPostResponseSchema.parse(await response.json()).post;
}

describe("thank-yous and reports", () => {
  it("reach the author once per reader; strangers and anonymous readers are refused", async () => {
    const author = await signedIn();
    const reader = await signedIn();
    const post = await publish(author, "窓辺の光がきれいだった");
    expect(post.status).toBe("published");

    expect((await send(newDevice(routes), "POST", `/api/posts/${post.id}/thanks`, { reaction: "thanks" })).status).toBe(401);
    expect((await send(reader, "POST", `/api/posts/${post.id}/thanks`, { reaction: "free text" })).status).toBe(422);
    expect((await send(reader, "POST", `/api/posts/${post.id}/thanks`, { reaction: "reached" })).status).toBe(204);
    expect((await send(reader, "POST", `/api/posts/${post.id}/thanks`, { reaction: "warm" })).status).toBe(409);

    const inbox = inboxResponseSchema.parse(await (await author.fetch("/api/posts/thanks")).json());
    expect(inbox.items).toEqual([{ postId: post.id, body: post.body, reactions: ["reached"] }]);
    expect(inboxResponseSchema.parse(await (await reader.fetch("/api/posts/thanks")).json()).items).toEqual([]);
  });

  it("accept a report without changing the post", async () => {
    const author = await signedIn();
    const post = await publish(author, "夕方の風がやさしかった");
    expect((await send(newDevice(routes), "POST", `/api/posts/${post.id}/report`, { reason: "other" })).status).toBe(401);
    expect((await send(await signedIn(), "POST", `/api/posts/${post.id}/report`, { reason: "advertising" })).status).toBe(204);
    const [row] = await database.owner<[{ status: string }]>`select status from app_private.posts where id = ${post.id}`;
    expect(row.status).toBe("published");
  });
});

describe("admin endpoints", () => {
  it("refuse a regular account (403) and an anonymous one (401) on every path, changing nothing", async () => {
    const author = await signedIn();
    const post = await publish(author, "これはどう？");
    expect(post.status).toBe("held");
    const before = await database.owner`select status, updated_at from app_private.posts where id = ${post.id}`;
    const calls: [string, string, unknown?][] = [
      ["GET", "/api/admin/queue"],
      ["POST", `/api/admin/posts/${post.id}/decision`, { decision: "publish", revision: 1 }],
      ["POST", `/api/admin/reports/${randomUUID()}/resolution`, { resolution: "kept" }],
      ["GET", "/api/admin/settings"],
      ["PUT", "/api/admin/settings", { postPointLimit: 100, appreciationLimitPerPost: 5 }],
      ["POST", "/api/admin/rules", { policy: {}, examples: [] }],
    ];
    const regular = await signedIn();
    for (const [method, path, body] of calls) {
      expect((await send(regular, method, path, body)).status, `${method} ${path}`).toBe(403);
      expect((await send(newDevice(routes), method, path, body)).status, `${method} ${path}`).toBe(401);
    }
    expect(await database.owner`select status, updated_at from app_private.posts where id = ${post.id}`).toEqual(before);
  });

  it("AZ-01 refuse a non-admin (403) and an anonymous caller (401) before checking the id or body, changing nothing", async () => {
    const readState = async () => ({
      posts: await database.owner`select id, status, updated_at from app_private.posts order by id`,
      settings: await database.owner`select * from app_private.app_settings order by 1`,
      rules: await database.owner`select version, status from app_private.moderation_rules order by version`,
    });
    const before = await readState();
    const calls: [string, string, unknown?, string?][] = [
      ["POST", "/api/admin/posts/not-a-uuid/decision", { decision: "publish", revision: 1 }],
      ["POST", `/api/admin/posts/${randomUUID()}/decision`, { decision: "nope" }],
      ["POST", "/api/admin/posts/not-a-uuid/decision", {}],
      ["POST", "/api/admin/reports/not-a-uuid/resolution", { resolution: "kept" }],
      ["POST", `/api/admin/reports/${randomUUID()}/resolution`, { resolution: "nope" }],
      ["PUT", "/api/admin/settings", { postPointLimit: 100000, appreciationLimitPerPost: -1 }],
      ["POST", "/api/admin/rules", {}],
      ["POST", "/api/admin/rules", { policy: "x".repeat(64 * 1024 + 1), examples: [] }],
    ];
    const regular = await signedIn();
    for (const [method, path, body] of calls) {
      expect((await send(regular, method, path, body)).status, `${method} ${path}`).toBe(403);
      expect((await send(newDevice(routes), method, path, body)).status, `${method} ${path}`).toBe(401);
    }
    expect(await readState()).toEqual(before);
  });

  it("let an admin see the queue and decide, with a conflict for a stale decision", async () => {
    const admin = await signedIn(true);
    const post = await publish(await signedIn(), "これは何だろう？");
    const queue = adminQueueSchema.parse(await (await admin.fetch("/api/admin/queue")).json());
    expect(queue.held.map((item) => item.postId)).toContain(post.id);
    expect((await send(admin, "POST", `/api/admin/posts/${post.id}/decision`, { decision: "publish", revision: 1 })).status).toBe(204);
    expect((await send(admin, "POST", `/api/admin/posts/${post.id}/decision`, { decision: "publish", revision: 1 })).status).toBe(409);
    expect((await send(admin, "PUT", "/api/admin/settings", { postPointLimit: 400, appreciationLimitPerPost: 1 })).status).toBe(422);
  });
});
