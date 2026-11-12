import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { registerWithKey } from "@/client/auth/flow";
import { generateKeyPair } from "@/shared/auth/keys";
import { createPostResponseSchema, formatErrorSchema } from "@/shared/posts/api";
import { newDevice, TEST_ORIGIN, type Device, type Route } from "./http-device";
import { createTestDatabase, type TestDatabase } from "./test-database";

// Step D through the Route Handlers with the local fake provider (MODERATION_PROVIDER=local-fake,
// as in local development), and with no provider, which must fail safe.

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
    { method: "GET", path: "/api/posts/mine", handler: (await import("@/app/api/posts/mine/route")).GET },
    { method: "POST", path: "/api/posts/[id]/retry", handler: (await import("@/app/api/posts/[id]/retry/route")).POST },
    { method: "POST", path: "/api/posts/[id]/revise", handler: (await import("@/app/api/posts/[id]/revise/route")).POST },
    { method: "POST", path: "/api/posts/[id]/appeal", handler: (await import("@/app/api/posts/[id]/appeal/route")).POST },
  ] as Route[];
});

afterAll(async () => {
  delete process.env.MODERATION_PROVIDER;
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

const post = (device: Device, path: string, body: unknown = {}) =>
  device.fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

async function create(device: Device, text: string) {
  const response = await post(device, "/api/posts", { body: text, language: "ja", requestKey: randomUUID() });
  return { status: response.status, json: (await response.json()) as unknown };
}

describe("posting with review", () => {
  it("publishes a fitting text right away and explains a rejection", async () => {
    const device = await signedIn();
    const published = await create(device, "窓辺で猫がのびをした");
    expect(published.status).toBe(201);
    expect(createPostResponseSchema.parse(published.json).post.status).toBe("published");

    const rejected = createPostResponseSchema.parse((await create(device, "誰か相談に乗ってほしい")).json).post;
    expect(rejected).toMatchObject({ status: "rejected", review: { ruleIds: ["off_purpose"] } });
    expect(rejected.review?.message).toContain("相談");
  });

  it("answers 422 with the format rules and stores nothing", async () => {
    const device = await signedIn();
    const result = await create(device, "見て😊 https://example.com");
    expect(result.status).toBe(422);
    expect(formatErrorSchema.parse(result.json).rules).toEqual(["format_emoji", "format_link"]);
    const history = (await (await device.fetch("/api/posts/mine")).json()) as { items: unknown[] };
    expect(history.items).toEqual([]);
  });

  it("revises a rejected draft and appeals another, owner only", async () => {
    const device = await signedIn();
    const other = await signedIn();
    const first = createPostResponseSchema.parse((await create(device, "相談させてください")).json).post;
    expect((await post(other, `/api/posts/${first.id}/revise`, { body: "夕焼け" })).status).toBe(404);
    const revised = await post(device, `/api/posts/${first.id}/revise`, { body: "夕焼けがきれいだった" });
    expect(revised.status).toBe(200);
    expect(createPostResponseSchema.parse(await revised.json()).post.status).toBe("published");

    const second = createPostResponseSchema.parse((await create(device, "悩みを聞いて")).json).post;
    expect((await post(newDevice(routes), `/api/posts/${second.id}/appeal`)).status).toBe(401);
    const appealed = await post(device, `/api/posts/${second.id}/appeal`);
    expect(createPostResponseSchema.parse(await appealed.json()).post.status).toBe("held");
    expect((await post(device, `/api/posts/${second.id}/appeal`)).status).toBe(409);
  });

  it("keeps the post reviewing without a provider, and retry works once one is there", async () => {
    const device = await signedIn();
    delete process.env.MODERATION_PROVIDER;
    let created;
    try {
      created = createPostResponseSchema.parse((await create(device, "空がやさしい色")).json).post;
    } finally {
      process.env.MODERATION_PROVIDER = "local-fake";
    }
    expect(created).toMatchObject({ status: "reviewing", review: null, reviewInProgress: false });
    const retried = await post(device, `/api/posts/${created.id}/retry`);
    expect(createPostResponseSchema.parse(await retried.json()).post.status).toBe("published");
    expect((await post(device, `/api/posts/${created.id}/retry`)).status).toBe(409);
  });

  it("refuses a status or decision sent by the client", async () => {
    const device = await signedIn();
    const response = await post(device, "/api/posts", {
      body: "本文",
      language: "ja",
      requestKey: randomUUID(),
      status: "published",
    });
    expect(response.status).toBe(422);
    const first = createPostResponseSchema.parse((await create(device, "相談がある")).json).post;
    expect((await post(device, `/api/posts/${first.id}/revise`, { body: "x", decision: "publish" })).status).toBe(422);
  });
});
