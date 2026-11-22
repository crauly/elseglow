import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDatabase, type TestDatabase } from "./test-database";

// The database itself enforces the post state machine (architecture.md "Post state machine"),
// the body rules (no edits after publication, erasure on deletion) and the runtime grants.

const CHECK = { code: "23514" };
const DENIED = { code: "42501" };
let database: TestDatabase;

beforeAll(async () => {
  database = await createTestDatabase();
});

afterAll(async () => {
  await database?.drop();
});

async function account(): Promise<string> {
  const key = Buffer.concat([Buffer.from([0x02]), randomBytes(32)]);
  const [row] = await database.owner<[{ id: string }]>`
    insert into app_private.accounts (public_key) values (${key}) returning id
  `;
  return row.id;
}

async function post(status = "reviewing"): Promise<string> {
  const owner = await account();
  const [row] = await database.runtime<[{ id: string }]>`
    insert into app_private.posts (owner_id, body, language, background_id, request_key, policy_version)
    values (${owner}, 'text', 'ja', 'bg-sakura', ${randomUUID()}, 1) returning id
  `;
  // Owner role sets up starting states; the trigger still checks the path.
  const path: Record<string, string[]> = {
    reviewing: [],
    published: ["published"],
    rejected: ["rejected"],
    held: ["held"],
    unpublished: ["published", "unpublished"],
    deleted: ["deleted"],
  };
  for (const next of path[status] ?? []) {
    if (next === "deleted") {
      await database.owner`update app_private.posts set status = 'deleted', body = null where id = ${row.id}`;
    } else {
      await database.owner`update app_private.posts set status = ${next} where id = ${row.id}`;
    }
  }
  return row.id;
}

const setStatus = (id: string, status: string) =>
  database.runtime`update app_private.posts set status = ${status} where id = ${id}`;

describe("state machine", () => {
  const allowed: [string, string][] = [
    ["reviewing", "published"],
    ["reviewing", "rejected"],
    ["reviewing", "held"],
    ["rejected", "held"],
    ["held", "published"],
    ["held", "rejected"],
    ["published", "unpublished"],
  ];
  it.each(allowed)("allows %s -> %s", async (from, to) => {
    const id = await post(from);
    await expect(setStatus(id, to)).resolves.toBeDefined();
  });

  const forbidden: [string, string][] = [
    ["reviewing", "unpublished"],
    ["published", "reviewing"],
    ["published", "held"],
    ["published", "rejected"],
    ["unpublished", "published"],
    ["unpublished", "reviewing"],
    ["held", "unpublished"],
    ["rejected", "published"],
    ["deleted", "published"],
    ["deleted", "reviewing"],
  ];
  it.each(forbidden)("forbids %s -> %s", async (from, to) => {
    const id = await post(from);
    await expect(setStatus(id, to)).rejects.toMatchObject(CHECK);
  });

  it.each(["reviewing", "published", "rejected", "held", "unpublished"])(
    "allows deletion from %s only together with erasing the body",
    async (from) => {
      const id = await post(from);
      await expect(setStatus(id, "deleted")).rejects.toMatchObject(CHECK);
      await database.runtime`update app_private.posts set status = 'deleted', body = null where id = ${id}`;
      const [row] = await database.owner<[{ body: string | null }]>`select body from app_private.posts where id = ${id}`;
      expect(row.body).toBeNull();
    },
  );
});

describe("body rules", () => {
  it.each(["reviewing", "published", "held", "unpublished"])("forbids editing the body of a %s post", async (status) => {
    const id = await post(status);
    await expect(database.runtime`update app_private.posts set body = 'changed' where id = ${id}`).rejects.toMatchObject(CHECK);
    await expect(database.owner`update app_private.posts set body = 'changed' where id = ${id}`).rejects.toMatchObject(CHECK);
  });

  it("allows a new body only when a rejected draft goes back to review", async () => {
    const id = await post("rejected");
    await expect(database.runtime`update app_private.posts set body = 'changed' where id = ${id}`).rejects.toMatchObject(CHECK);
    await database.runtime`update app_private.posts set body = 'revised', status = 'reviewing', review_revision = review_revision + 1 where id = ${id}`;
  });

  it("refuses to erase the body without deleting, and to delete with a body", async () => {
    const id = await post("published");
    await expect(database.owner`update app_private.posts set body = null where id = ${id}`).rejects.toMatchObject(CHECK);
  });

  it("bumps updated_at on every change", async () => {
    const id = await post("reviewing");
    const [before] = await database.owner<[{ updated_at: Date }]>`select updated_at from app_private.posts where id = ${id}`;
    await new Promise((resolve) => setTimeout(resolve, 20));
    await setStatus(id, "held");
    const [after] = await database.owner<[{ updated_at: Date }]>`select updated_at from app_private.posts where id = ${id}`;
    expect(after.updated_at.getTime()).toBeGreaterThan(before.updated_at.getTime());
  });
});

describe("runtime grants and constraints", () => {
  it("cannot set the status, owner or random key on insert", async () => {
    const owner = await account();
    await expect(
      database.runtime`
        insert into app_private.posts (owner_id, body, language, background_id, request_key, policy_version, status)
        values (${owner}, 'x', 'ja', 'bg-sakura', ${randomUUID()}, 1, 'published')
      `,
    ).rejects.toMatchObject(DENIED);
    const id = await post();
    await expect(database.runtime`update app_private.posts set owner_id = ${owner} where id = ${id}`).rejects.toMatchObject(DENIED);
    await expect(database.runtime`update app_private.posts set random_key = 0 where id = ${id}`).rejects.toMatchObject(DENIED);
    await expect(database.runtime`delete from app_private.posts where id = ${id}`).rejects.toMatchObject(DENIED);
  });

  it.each([
    ["an unknown background", { background_id: "bg-night", language: "ja", body: "x" }],
    ["an unsupported language", { background_id: "bg-sakura", language: "es", body: "x" }],
    ["an empty body", { background_id: "bg-sakura", language: "ja", body: "" }],
  ])("rejects %s", async (_label, row) => {
    const owner = await account();
    await expect(
      database.runtime`
        insert into app_private.posts (owner_id, body, language, background_id, request_key, policy_version)
        values (${owner}, ${row.body}, ${row.language}, ${row.background_id}, ${randomUUID()}, 1)
      `,
    ).rejects.toMatchObject(CHECK);
  });

  it("keeps one post per owner and request key", async () => {
    const owner = await account();
    const key = randomUUID();
    const insert = () => database.runtime`
      insert into app_private.posts (owner_id, body, language, background_id, request_key, policy_version)
      values (${owner}, 'x', 'ja', 'bg-sakura', ${key}, 1)
    `;
    await insert();
    await expect(insert()).rejects.toMatchObject({ code: "23505" });
  });
});

describe("publishedPostById (return to a post after sign-in)", () => {
  it("returns public fields of a published post only, and nothing for any other state", async () => {
    const { publishedPostById } = await import("@/server/repositories/posts");
    const published = await post("published");
    const found = await publishedPostById(database.runtime, published);
    expect(found).toEqual({ id: published, body: "text", language: "ja", backgroundId: "bg-sakura" });
    for (const status of ["reviewing", "rejected", "held", "unpublished", "deleted"]) {
      expect(await publishedPostById(database.runtime, await post(status))).toBeUndefined();
    }
    expect(await publishedPostById(database.runtime, randomUUID())).toBeUndefined();
  });
});
