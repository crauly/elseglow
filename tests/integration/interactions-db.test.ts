import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDatabase, type TestDatabase } from "./test-database";

// Database protections of step E: fixed codes, one open report per reporter and post, final
// resolutions, append-only appreciations, and the active rule version kept unique.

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
  const [row] = await database.owner<[{ id: string }]>`insert into app_private.accounts (public_key) values (${key}) returning id`;
  return row.id;
}

async function publishedPost(): Promise<string> {
  const [post] = await database.runtime<[{ id: string }]>`
    insert into app_private.posts (owner_id, body, language, background_id, request_key, policy_version)
    values (${await account()}, 'text', 'ja', 'bg-sakura', ${randomUUID()}, 1) returning id
  `;
  await database.owner`update app_private.posts set status = 'published' where id = ${post.id}`;
  return post.id;
}

describe("appreciations", () => {
  it("accept only the fixed codes and cannot be edited or deleted by the runtime", async () => {
    const post = await publishedPost();
    const sender = await account();
    await expect(
      database.runtime`insert into app_private.appreciations (post_id, sender_id, reaction_code) values (${post}, ${sender}, 'love')`,
    ).rejects.toMatchObject(CHECK);
    await database.runtime`insert into app_private.appreciations (post_id, sender_id, reaction_code) values (${post}, ${sender}, 'thanks')`;
    await expect(database.runtime`update app_private.appreciations set reaction_code = 'warm'`).rejects.toMatchObject(DENIED);
    await expect(database.runtime`delete from app_private.appreciations`).rejects.toMatchObject(DENIED);
  });
});

describe("reports", () => {
  it("allow one open report per reporter and post, and a resolved report is final", async () => {
    const post = await publishedPost();
    const reporter = await account();
    const file = () =>
      database.runtime`insert into app_private.reports (post_id, reporter_id, reason_code) values (${post}, ${reporter}, 'other') returning id`;
    const [report] = await file();
    await expect(file()).rejects.toMatchObject({ code: "23505" });
    await expect(
      database.runtime`update app_private.reports set status = 'resolved' where id = ${report!.id}`,
    ).rejects.toMatchObject(CHECK);
    const admin = await account();
    await database.runtime`
      update app_private.reports set status = 'resolved', resolution = 'kept', resolved_by = ${admin}, resolved_at = now() where id = ${report!.id}
    `;
    await expect(
      database.runtime`update app_private.reports set resolution = 'unpublished' where id = ${report!.id}`,
    ).rejects.toMatchObject(CHECK);
    await file();
  });

  it("refuse unknown reasons and a 'kept' without the deciding account", async () => {
    const post = await publishedPost();
    await expect(
      database.runtime`insert into app_private.reports (post_id, reporter_id, reason_code) values (${post}, ${await account()}, 'spam')`,
    ).rejects.toMatchObject(CHECK);
    const [report] = await database.runtime<[{ id: string }]>`
      insert into app_private.reports (post_id, reporter_id, reason_code) values (${post}, ${await account()}, 'other') returning id
    `;
    await expect(
      database.runtime`update app_private.reports set status = 'resolved', resolution = 'kept', resolved_at = now() where id = ${report.id}`,
    ).rejects.toMatchObject(CHECK);
  });
});

describe("moderation_rules", () => {
  it("never reactivates a retired version", async () => {
    await database.owner`insert into app_private.moderation_rules (version, status, policy) values (9, 'draft', '{}')`;
    await database.runtime`update app_private.moderation_rules set status = 'retired' where version = 9`;
    await expect(database.runtime`update app_private.moderation_rules set status = 'draft' where version = 9`).rejects.toMatchObject(CHECK);
  });
});
