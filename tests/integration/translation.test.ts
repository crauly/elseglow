import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AccountId, SessionId } from "@/server/domain/accounts";
import type { Actor } from "@/server/services/authorization";
import { createPost, deletePost } from "@/server/services/posts";
import { decidePost } from "@/server/services/admin";
import { storeTranslation } from "@/server/repositories/translations";
import { displayedPost } from "@/server/services/translation";
import { createTranslationGuard } from "@/server/translation/guard";
import type { TranslationProvider, TranslationRequest } from "@/server/translation/provider";
import { displayedPostSchema } from "@/shared/translation";
import { newDevice, TEST_ORIGIN, type Route } from "./http-device";
import { createTestDatabase, type TestDatabase } from "./test-database";

// Step F: display translations of published posts (START HERE v2.0): reuse per original version,
// target and engine; fallback to the original with its language; nothing for non-published or
// deleted posts; deletion erases the copies (TD v0.6 C).

let database: TestDatabase;
let routes: Route[];

beforeAll(async () => {
  database = await createTestDatabase();
  process.env.DATABASE_URL = database.runtimeUrl;
  process.env.APP_ORIGIN = TEST_ORIGIN;
  routes = [
    { method: "GET", path: "/api/posts/[id]/translation", handler: (await import("@/app/api/posts/[id]/translation/route")).GET },
  ] as Route[];
});

afterAll(async () => {
  const { db } = await import("@/server/db/client");
  await db().end();
  await database?.drop();
});

async function newActor(role: "user" | "admin" = "user"): Promise<Actor> {
  const key = Buffer.concat([Buffer.from([0x02]), randomBytes(32)]);
  const [row] = await database.owner<[{ id: string }]>`
    insert into app_private.accounts (public_key, role) values (${key}, ${role}) returning id
  `;
  return { kind: "account", accountId: row.id as AccountId, sessionId: randomUUID() as SessionId, role };
}

const decide = (decision: "publish" | "hold") => ({
  review: async () => ({ decision, rule_ids: [], certainty: null, reason: "r", user_message: "m" }),
});

async function post(decision: "publish" | "hold" = "publish", language: "ja" | "en" = "ja") {
  const author = await newActor();
  const result = await createPost(database.runtime, author, { body: `朝の光 ${randomUUID()}`, language, requestKey: randomUUID() }, { provider: decide(decision) });
  if (!result.ok) throw new Error(result.error.code);
  return { author, post: result.value.post };
}

/** Records every request; answers with a fixed result. */
function recording(answer: (request: TranslationRequest) => unknown, engine = "test-engine-1"): TranslationProvider & { calls: TranslationRequest[] } {
  const calls: TranslationRequest[] = [];
  return {
    engine,
    calls,
    async translate(request) {
      calls.push(request);
      return answer(request);
    },
  };
}

const storedFor = (postId: string) => database.owner`select engine, target_language, revision from app_private.post_translations where post_id = ${postId}`;

describe("display translations", () => {
  it("translate a published post once per original version, target and engine, then reuse it", async () => {
    const { post: original } = await post();
    const provider = recording((request) => ({ text: `Morning light (${request.from}→${request.to})` }));
    const first = await displayedPost(database.runtime, original.id, "en", { provider });
    expect(first).toEqual({ ok: true, value: { body: "Morning light (ja→en)", language: "en", originalLanguage: "ja", translated: true } });
    // The engine gets the text and the languages only.
    expect(provider.calls).toEqual([{ text: original.body, from: "ja", to: "en" }]);
    expect(await displayedPost(database.runtime, original.id, "en", { provider })).toEqual(first);
    expect(provider.calls).toHaveLength(1);
    expect(await storedFor(original.id)).toEqual([{ engine: "test-engine-1", target_language: "en", revision: 1 }]);
    // Another engine version is a different key.
    const next = recording(() => ({ text: "Morning light v2" }), "test-engine-2");
    expect((await displayedPost(database.runtime, original.id, "en", { provider: next })).ok).toBe(true);
    expect(next.calls).toHaveLength(1);
  });

  it("show the original without calling the engine when it is already in the reader's language", async () => {
    const { post: original } = await post();
    const provider = recording(() => ({ text: "x" }));
    expect(await displayedPost(database.runtime, original.id, "ja", { provider })).toEqual({
      ok: true,
      value: { body: original.body, language: "ja", originalLanguage: "ja", translated: false },
    });
    expect(provider.calls).toHaveLength(0);
  });

  it.each([
    ["an engine error", recording(() => Promise.reject(new Error("down")))],
    ["an empty answer", recording(() => ({ text: "  " }))],
    ["an invalid answer", recording(() => ({ text: "x", extra: 1 }))],
    ["a slow engine", recording(() => new Promise((resolve) => setTimeout(() => resolve({ text: "late" }), 200)))],
  ])("fall back to the original with its language on %s, storing nothing", async (_name, provider) => {
    const { post: original } = await post();
    expect(await displayedPost(database.runtime, original.id, "en", { provider, timeoutMs: 50 })).toEqual({
      ok: true,
      value: { body: original.body, language: "ja", originalLanguage: "ja", translated: false, fallback: true },
    });
    expect(await storedFor(original.id)).toHaveLength(0);
  });

  it("do not call a failing engine again for the same post while the guard remembers the failure", async () => {
    const { post: original } = await post();
    const provider = recording(() => Promise.reject(new Error("quota")));
    const guard = createTranslationGuard({ perMinute: 100, failureTtlMs: 60_000 });
    for (let attempt = 0; attempt < 3; attempt++) {
      const shown = await displayedPost(database.runtime, original.id, "en", { provider, guard });
      expect(shown.ok && shown.value).toMatchObject({ translated: false, fallback: true });
    }
    expect(provider.calls).toHaveLength(1);
  });

  it("fall back instead of failing when the configured engine has no key", async () => {
    const { post: original } = await post();
    process.env.TRANSLATION_PROVIDER = "gemini";
    delete process.env.GEMINI_API_KEY;
    try {
      const shown = await displayedPost(database.runtime, original.id, "en");
      expect(shown.ok && shown.value).toMatchObject({ body: original.body, translated: false, fallback: true });
    } finally {
      delete process.env.TRANSLATION_PROVIDER;
    }
  });

  it("fall back when no engine is configured (the default)", async () => {
    const { post: original } = await post();
    const shown = await displayedPost(database.runtime, original.id, "en");
    expect(shown.ok && shown.value).toMatchObject({ body: original.body, translated: false, fallback: true });
  });

  it("never translate or serve a post that is not published, and erase translations on deletion", async () => {
    const provider = recording(() => ({ text: "translated" }));
    const { post: held } = await post("hold");
    expect(await displayedPost(database.runtime, held.id, "en", { provider })).toEqual({ ok: false, error: { code: "not_found" } });
    expect(provider.calls).toHaveLength(0);

    const { post: unpublishedLater } = await post();
    await displayedPost(database.runtime, unpublishedLater.id, "en", { provider });
    expect((await decidePost(database.runtime, await newActor("admin"), unpublishedLater.id, { decision: "unpublish", ruleIds: [] })).ok).toBe(true);
    expect(await displayedPost(database.runtime, unpublishedLater.id, "en", { provider })).toEqual({ ok: false, error: { code: "not_found" } });

    const { author, post: deletedLater } = await post();
    await displayedPost(database.runtime, deletedLater.id, "en", { provider });
    expect(await storedFor(deletedLater.id)).toHaveLength(1);
    expect((await deletePost(database.runtime, author, deletedLater.id)).ok).toBe(true);
    expect(await storedFor(deletedLater.id)).toHaveLength(0);
    expect(await displayedPost(database.runtime, deletedLater.id, "en", { provider })).toEqual({ ok: false, error: { code: "not_found" } });
  });

  it("leave no copy when a deletion races with storing a translation, in either order", async () => {
    // Deletion first: storing afterwards finds no published post and writes nothing.
    const { author: firstAuthor, post: first } = await post();
    expect((await deletePost(database.runtime, firstAuthor, first.id)).ok).toBe(true);
    await storeTranslation(database.runtime, { postId: first.id, revision: 1, target: "en", engine: "test-engine-1" }, "late");
    expect(await storedFor(first.id)).toHaveLength(0);

    // Store first: the same steps as storeTranslation, held open; the deletion waits for the
    // share lock and then erases the row the store committed.
    const { author, post: second } = await post();
    let release: () => void = () => {};
    let locked: () => void = () => {};
    const isLocked = new Promise<void>((resolve) => (locked = resolve));
    const store = database.runtime.begin(async (tx) => {
      await tx`select id from app_private.posts where id = ${second.id} and status = 'published' for share`;
      locked();
      await new Promise<void>((resolve) => (release = resolve));
      await tx`insert into app_private.post_translations (post_id, revision, target_language, engine, body) values (${second.id}, 1, 'en', 'test-engine-1', 'copy')`;
    });
    await isLocked;
    const deletion = deletePost(database.runtime, author, second.id);
    release();
    await store;
    expect((await deletion).ok).toBe(true);
    expect(await storedFor(second.id)).toHaveLength(0);
  });

  it("are never rewritten by the runtime role", async () => {
    const { post: original } = await post();
    await displayedPost(database.runtime, original.id, "en", { provider: recording(() => ({ text: "fixed" })) });
    await expect(database.runtime`update app_private.post_translations set body = 'changed' where post_id = ${original.id}`).rejects.toMatchObject({ code: "42501" });
  });
});

describe("GET /api/posts/[id]/translation", () => {
  it("returns only the displayed text and languages, 404 for non-published posts and 422 for other languages", async () => {
    const device = newDevice(routes);
    const { post: original } = await post();
    const response = await device.fetch(`/api/posts/${original.id}/translation?to=en`);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    // No engine configured in tests: the original with its language.
    expect(displayedPostSchema.parse(await response.json())).toEqual({ body: original.body, language: "ja", originalLanguage: "ja", translated: false, fallback: true });
    const { post: held } = await post("hold");
    expect((await device.fetch(`/api/posts/${held.id}/translation?to=en`)).status).toBe(404);
    expect((await device.fetch(`/api/posts/${randomUUID()}/translation?to=en`)).status).toBe(404);
    expect((await device.fetch(`/api/posts/${original.id}/translation?to=fr`)).status).toBe(422);
    expect((await device.fetch(`/api/posts/not-a-uuid/translation?to=en`)).status).toBe(404);
  });
});
