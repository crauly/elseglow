import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AccountId, SessionId } from "@/server/domain/accounts";
import type { Actor } from "@/server/services/authorization";
import { createPost, deletePost, FEED_BATCH_SIZE, ownPosts, publicFeed } from "@/server/services/posts";
import { BACKGROUND_IDS } from "@/shared/posts/backgrounds";
import { createTestDatabase, type TestDatabase } from "./test-database";

// Step C acceptance at the service level: point limit from app_settings, background stored or
// picked, request-key idempotency, owner-only history and deletion, public feed fields only.

let database: TestDatabase;

beforeAll(async () => {
  database = await createTestDatabase();
});

afterAll(async () => {
  await database?.drop();
});

async function newActor(): Promise<Actor> {
  const key = Buffer.concat([Buffer.from([0x03]), randomBytes(32)]);
  const [row] = await database.owner<[{ id: string }]>`
    insert into app_private.accounts (public_key) values (${key}) returning id
  `;
  return { kind: "account", accountId: row.id as AccountId, sessionId: randomUUID() as SessionId, role: "user" };
}

const input = (body = "朝の光がきれいだった", extra: Record<string, unknown> = {}) => ({
  body,
  language: "ja" as const,
  requestKey: randomUUID(),
  ...extra,
});

async function create(actor: Actor, body?: string, extra: Record<string, unknown> = {}) {
  const result = await createPost(database.runtime, actor, input(body, extra));
  if (!result.ok) throw new Error(result.error.code);
  return result.value.post;
}

const publish = (id: string) => database.owner`update app_private.posts set status = 'published' where id = ${id}`;

describe("createPost", () => {
  it("requires a session", async () => {
    expect(await createPost(database.runtime, { kind: "anonymous" }, input())).toEqual({
      ok: false,
      error: { code: "unauthenticated" },
    });
  });

  it("stores the original in reviewing with the chosen background, normalized and trimmed", async () => {
    const actor = await newActor();
    const post = await create(actor, "  e\u0301te\u0301 \n", { backgroundId: "bg-evening", language: "en" });
    expect(post).toMatchObject({ body: "été", status: "reviewing", backgroundId: "bg-evening", language: "en" });
  });

  it("picks one of the 6 backgrounds when none is chosen, and not always the same one", async () => {
    const actor = await newActor();
    const seen = new Set<string>();
    for (let i = 0; i < 30; i += 1) seen.add((await create(actor, `text ${i}`)).backgroundId);
    for (const id of seen) expect(BACKGROUND_IDS).toContain(id);
    expect(seen.size).toBeGreaterThan(1);
  });

  it("applies the point limit from app_settings", async () => {
    const actor = await newActor();
    expect((await createPost(database.runtime, actor, input("あ".repeat(30)))).ok).toBe(true);
    expect(await createPost(database.runtime, actor, input("あ".repeat(31)))).toEqual({
      ok: false,
      error: { code: "validation_failed" },
    });
    await database.owner`update app_private.app_settings set value = '40'::jsonb where key = 'post_point_limit'`;
    try {
      expect((await createPost(database.runtime, actor, input("あ".repeat(31)))).ok).toBe(true);
    } finally {
      await database.owner`update app_private.app_settings set value = '30'::jsonb where key = 'post_point_limit'`;
    }
  });

  it("answers validation_failed, not a server error, for a text over the storage bound", async () => {
    const text = ("x" + "\u0301".repeat(12)).repeat(80);
    expect(await createPost(database.runtime, await newActor(), input(text))).toEqual({
      ok: false,
      error: { code: "validation_failed" },
    });
  });

  it.each([["empty", ""], ["whitespace only", " \n\t "]])("rejects an %s body", async (_label, body) => {
    expect(await createPost(database.runtime, await newActor(), input(body))).toEqual({
      ok: false,
      error: { code: "validation_failed" },
    });
  });

  it("returns the same post for a retry with the same request key, even concurrently", async () => {
    const actor = await newActor();
    const request = input("同じ送信を二回");
    const results = await Promise.all(Array.from({ length: 5 }, () => createPost(database.runtime, actor, request)));
    const ids = new Set(results.map((result) => (result.ok ? result.value.post.id : result.error.code)));
    expect(ids.size).toBe(1);
    expect(results.filter((result) => result.ok && result.value.created)).toHaveLength(1);
  });

  it("refuses the same request key with a different text, and keeps the original", async () => {
    const actor = await newActor();
    const request = input("最初の文");
    const first = await createPost(database.runtime, actor, request);
    expect(await createPost(database.runtime, actor, { ...request, body: "差し替えた文" })).toEqual({
      ok: false,
      error: { code: "conflict" },
    });
    const history = await ownPosts(database.runtime, actor, null);
    expect(history.ok && history.value.items.map((post) => post.body)).toEqual(["最初の文"]);
    expect(first.ok).toBe(true);
  });

  it("allows the same text again with a new request key", async () => {
    const actor = await newActor();
    const a = await create(actor, "同じ本文");
    const b = await create(actor, "同じ本文");
    expect(a.id).not.toBe(b.id);
  });

  it("lets two accounts use the same request key independently", async () => {
    const requestKey = randomUUID();
    const a = await createPost(database.runtime, await newActor(), input("a", { requestKey }));
    const b = await createPost(database.runtime, await newActor(), input("b", { requestKey }));
    expect(a.ok && b.ok && a.value.post.id !== b.value.post.id).toBe(true);
  });
});

describe("ownPosts and deletePost", () => {
  it("shows only the owner's own posts, newest first, with time and status", async () => {
    const owner = await newActor();
    const other = await newActor();
    const first = await create(owner, "一つ目");
    const second = await create(owner, "二つ目");
    await create(other, "他の人");
    const history = await ownPosts(database.runtime, owner, null);
    expect(history.ok && history.value.items.map((post) => post.id)).toEqual([second.id, first.id]);
    expect(history.ok && history.value.items[0]).toMatchObject({ status: "reviewing", createdAt: expect.any(String) });
  });

  it("paginates with a bounded page size and a cursor", async () => {
    const owner = await newActor();
    for (let i = 0; i < 23; i += 1) await create(owner, `post ${i}`);
    const page1 = await ownPosts(database.runtime, owner, null);
    if (!page1.ok) throw new Error("page1");
    expect(page1.value.items).toHaveLength(20);
    expect(page1.value.nextCursor).not.toBeNull();
    const page2 = await ownPosts(database.runtime, owner, page1.value.nextCursor);
    if (!page2.ok) throw new Error("page2");
    expect(page2.value.items).toHaveLength(3);
    expect(page2.value.nextCursor).toBeNull();
    const all = [...page1.value.items, ...page2.value.items].map((post) => post.id);
    expect(new Set(all).size).toBe(23);
    expect(await ownPosts(database.runtime, owner, "not-a-cursor")).toEqual({ ok: false, error: { code: "validation_failed" } });
  });

  it("does not skip posts that differ only in microseconds at a page boundary", async () => {
    const owner = await newActor();
    const ids: string[] = [];
    for (let i = 0; i < 22; i += 1) ids.push((await create(owner, `same ms ${i}`)).id);
    // All within one millisecond, each a microsecond apart. created_at is immutable for every
    // caller, so the test setup briefly disables the guard in its own transaction.
    await database.owner.begin(async (tx) => {
      await tx.unsafe("alter table app_private.posts disable trigger posts_guard");
      await tx.unsafe(
        `update app_private.posts set created_at = timestamptz '2026-01-01 00:00:00.000000+00' + (numbered.n * interval '1 microsecond')
         from (select id as pid, row_number() over (order by created_at) as n from app_private.posts where owner_id = $1) numbered
         where id = numbered.pid`,
        [owner.kind === "account" ? owner.accountId : ""],
      );
      await tx.unsafe("alter table app_private.posts enable trigger posts_guard");
    });
    const page1 = await ownPosts(database.runtime, owner, null);
    if (!page1.ok || !page1.value.nextCursor) throw new Error("page1");
    const page2 = await ownPosts(database.runtime, owner, page1.value.nextCursor);
    if (!page2.ok) throw new Error("page2");
    const seen = [...page1.value.items, ...page2.value.items].map((post) => post.id);
    expect(new Set(seen)).toEqual(new Set(ids));
  });

  it("deletes the owner's post: gone from history and feed, body erased", async () => {
    const owner = await newActor();
    const post = await create(owner, "消す投稿");
    await publish(post.id);
    expect(await deletePost(database.runtime, owner, post.id)).toEqual({ ok: true, value: undefined });

    const history = await ownPosts(database.runtime, owner, null);
    expect(history.ok && history.value.items).toEqual([]);
    const [row] = await database.owner<[{ body: string | null; status: string }]>`
      select body, status from app_private.posts where id = ${post.id}
    `;
    expect(row).toEqual({ body: null, status: "deleted" });
    for (let i = 0; i < 5; i += 1) {
      expect((await publicFeed(database.runtime)).map((item) => item.id)).not.toContain(post.id);
    }
    expect(await deletePost(database.runtime, owner, post.id)).toEqual({ ok: false, error: { code: "not_found" } });
  });

  it("does not let another account delete or see a post, and answers as if it did not exist", async () => {
    const owner = await newActor();
    const intruder = await newActor();
    const post = await create(owner, "私の投稿");
    expect(await deletePost(database.runtime, intruder, post.id)).toEqual({ ok: false, error: { code: "not_found" } });
    expect(await deletePost(database.runtime, intruder, randomUUID())).toEqual({ ok: false, error: { code: "not_found" } });
    const [row] = await database.owner<[{ status: string }]>`select status from app_private.posts where id = ${post.id}`;
    expect(row.status).toBe("reviewing");
  });

  it("can delete a post that is still under review", async () => {
    const owner = await newActor();
    const post = await create(owner, "審査中");
    expect((await deletePost(database.runtime, owner, post.id)).ok).toBe(true);
  });

  it("refuses a retry with the key of a deleted post rather than reviving it", async () => {
    const owner = await newActor();
    const request = input("消して再送");
    const created = await createPost(database.runtime, owner, request);
    if (!created.ok) throw new Error("create");
    await deletePost(database.runtime, owner, created.value.post.id);
    expect(await createPost(database.runtime, owner, request)).toEqual({ ok: false, error: { code: "conflict" } });
  });
});

describe("publicFeed", () => {
  it("returns only published posts with public fields only", async () => {
    const owner = await newActor();
    const published = await create(owner, "公開された投稿");
    await publish(published.id);
    const hidden: string[] = [];
    for (const status of ["reviewing", "rejected", "held", "unpublished"]) {
      const post = await create(owner, `非公開 ${status}`);
      if (status === "unpublished") await publish(post.id);
      if (status !== "reviewing") {
        await database.owner`update app_private.posts set status = ${status} where id = ${post.id}`;
      }
      hidden.push(post.id);
    }

    const seen = new Map<string, Record<string, unknown>>();
    for (let i = 0; i < 20; i += 1) {
      for (const item of await publicFeed(database.runtime)) seen.set(item.id, item as unknown as Record<string, unknown>);
    }
    for (const id of hidden) expect(seen.has(id)).toBe(false);
    for (const item of seen.values()) {
      expect(Object.keys(item).sort()).toEqual(["backgroundId", "body", "id", "language"]);
    }
  });

  it("returns at most one batch and reaches every published post across requests", async () => {
    const owner = await newActor();
    const ids: string[] = [];
    for (let i = 0; i < 25; i += 1) {
      const post = await create(owner, `ランダム ${i}`);
      await publish(post.id);
      ids.push(post.id);
    }
    const seen = new Set<string>();
    for (let i = 0; i < 60; i += 1) {
      const batch = await publicFeed(database.runtime);
      expect(batch.length).toBeLessThanOrEqual(FEED_BATCH_SIZE);
      expect(new Set(batch.map((item) => item.id)).size).toBe(batch.length);
      for (const item of batch) seen.add(item.id);
    }
    for (const id of ids) expect(seen.has(id)).toBe(true);
  });

  it("uses the partial random-key index rather than sorting the table", async () => {
    await database.owner.unsafe("analyze app_private.posts");
    const plan = await database.owner.begin(async (tx) => {
      await tx.unsafe("set local enable_seqscan = off");
      return tx.unsafe<{ "QUERY PLAN": string }[]>(
        "explain select id from app_private.posts where status = 'published' and random_key >= 0.5 order by random_key limit 10",
      );
    });
    expect(plan.map((row) => row["QUERY PLAN"]).join("\n")).toMatch(/posts_published_random_idx/);
  });
});
