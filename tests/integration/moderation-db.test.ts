import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDatabase, type TestDatabase } from "./test-database";

// Database-level protections of step D: review history is append-only, review columns move only
// with the state machine, one active rule version, and the runtime cannot record admin decisions.

const CHECK = { code: "23514" };
const DENIED = { code: "42501" };
let database: TestDatabase;

beforeAll(async () => {
  database = await createTestDatabase();
});

afterAll(async () => {
  await database?.drop();
});

async function reviewingPost(): Promise<string> {
  const key = Buffer.concat([Buffer.from([0x02]), randomBytes(32)]);
  const [account] = await database.owner<[{ id: string }]>`insert into app_private.accounts (public_key) values (${key}) returning id`;
  const [post] = await database.runtime<[{ id: string }]>`
    insert into app_private.posts (owner_id, body, language, background_id, request_key, policy_version)
    values (${account.id}, 'text', 'ja', 'bg-sakura', ${randomUUID()}, 1) returning id
  `;
  return post.id;
}

const insertReview = (postId: string, fields: Record<string, unknown> = {}) => {
  const row = { source: "ai", decision: "publish", rule_ids: [] as string[], attempt_id: randomUUID(), certainty: null, ...fields };
  return database.runtime`
    insert into app_private.post_reviews (post_id, revision, source, decision, rule_ids, reason, user_message, certainty, policy_version, attempt_id)
    values (${postId}, 1, ${row.source as string}, ${row.decision as string}, ${row.rule_ids as string[]}::text[], 'r', 'm', ${row.certainty as string | null}, 1, ${row.attempt_id as string | null})
    returning id
  `;
};

describe("moderation_rules", () => {
  it("has exactly one active version; a version is never rewritten and a retired one stays retired", async () => {
    const rows = await database.runtime<{ version: number }[]>`select version from app_private.moderation_rules where status = 'active'`;
    expect(rows.map((row) => row.version)).toEqual([1]);
    await expect(database.runtime`update app_private.moderation_rules set policy = '{}'`).rejects.toMatchObject(DENIED);
    await expect(database.owner`update app_private.moderation_rules set policy = '{}' where version = 1`).rejects.toMatchObject(CHECK);
    await expect(database.runtime`delete from app_private.moderation_rules`).rejects.toMatchObject(DENIED);
    await expect(
      database.owner`insert into app_private.moderation_rules (version, status, policy) values (2, 'active', '{}')`,
    ).rejects.toMatchObject({ code: "23505" });
  });
});

describe("post_reviews", () => {
  it("is append-only: no edits, no deletes", async () => {
    const id = await reviewingPost();
    const [review] = await insertReview(id);
    await expect(database.runtime`update app_private.post_reviews set decision = 'reject' where id = ${review!.id}`).rejects.toMatchObject(DENIED);
    await expect(database.runtime`delete from app_private.post_reviews where id = ${review!.id}`).rejects.toMatchObject(DENIED);
    await expect(database.owner`update app_private.post_reviews set decision = 'hold' where id = ${review!.id}`).rejects.toMatchObject(CHECK);
  });

  it("allows erasing the texts only once the post is deleted", async () => {
    const id = await reviewingPost();
    await insertReview(id);
    await expect(database.runtime`update app_private.post_reviews set reason = null where post_id = ${id}`).rejects.toMatchObject(CHECK);
    await database.runtime`update app_private.posts set status = 'deleted', body = null where id = ${id}`;
    await database.runtime`update app_private.post_reviews set reason = null, user_message = null where post_id = ${id}`;
    await expect(database.runtime`update app_private.post_reviews set reason = 'new' where post_id = ${id}`).rejects.toMatchObject(CHECK);
  });

  it("records an admin decision only with the deciding account (the admin check is in the admin service)", async () => {
    const id = await reviewingPost();
    await expect(insertReview(id, { source: "admin", attempt_id: null })).rejects.toMatchObject(CHECK);
    await expect(
      database.runtime`
        insert into app_private.post_reviews (post_id, revision, source, decision, decided_by)
        values (${id}, 1, 'admin', 'publish', ${randomUUID()})
      `,
    ).rejects.toMatchObject({ code: "23503" });
  });

  it("requires a rule for a rejection, an attempt id for AI rows, and allows one appeal per revision", async () => {
    const id = await reviewingPost();
    await expect(insertReview(id, { decision: "reject", certainty: "certain" })).rejects.toMatchObject(CHECK);
    await expect(insertReview(id, { decision: "reject", rule_ids: ["attack"] })).rejects.toMatchObject(CHECK);
    await expect(insertReview(id, { decision: "publish", certainty: "certain" })).rejects.toMatchObject(CHECK);
    await insertReview(id, { decision: "reject", rule_ids: ["attack"], certainty: "presumed" });
    await expect(insertReview(id, { attempt_id: null })).rejects.toMatchObject(CHECK);
    const appeal = () => database.runtime`
      insert into app_private.post_reviews (post_id, revision, source, decision) values (${id}, 1, 'appeal', 'appeal')
    `;
    await appeal();
    await expect(appeal()).rejects.toMatchObject({ code: "23505" });
  });
});

describe("review columns on posts", () => {
  it("keeps revision and policy version fixed except on a revision, which must increment", async () => {
    const id = await reviewingPost();
    await expect(database.runtime`update app_private.posts set review_revision = 2 where id = ${id}`).rejects.toMatchObject(CHECK);
    await database.runtime`update app_private.posts set status = 'rejected' where id = ${id}`;
    await expect(
      database.runtime`update app_private.posts set status = 'reviewing', body = 'b' where id = ${id}`,
    ).rejects.toMatchObject(CHECK);
    await database.runtime`update app_private.posts set status = 'reviewing', body = 'b', review_revision = 2 where id = ${id}`;
  });

  it("allows a review attempt only while reviewing, with both lease columns together", async () => {
    const id = await reviewingPost();
    await expect(database.runtime`update app_private.posts set review_attempt_id = ${randomUUID()} where id = ${id}`).rejects.toMatchObject(CHECK);
    await database.runtime`update app_private.posts set review_attempt_id = ${randomUUID()}, review_lease_until = now() where id = ${id}`;
    await expect(database.runtime`update app_private.posts set status = 'published' where id = ${id}`).rejects.toMatchObject(CHECK);
    await database.runtime`update app_private.posts set status = 'published', review_attempt_id = null, review_lease_until = null where id = ${id}`;
  });
});
