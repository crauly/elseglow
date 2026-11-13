import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AccountId, SessionId } from "@/server/domain/accounts";
import type { Actor } from "@/server/services/authorization";
import { addRuleVersion, adminQueue, decidePost, getSettings, resolveReport, ruleCatalog, updateSettings } from "@/server/services/admin";
import { reportPost, sendThanks, thanksInbox } from "@/server/services/interactions";
import { createPost, deletePost, ownPosts, publicFeed } from "@/server/services/posts";
import { appealPost, revisePost } from "@/server/services/review";
import { createTestDatabase, type TestDatabase } from "./test-database";

// Step E acceptance: thank-yous within the limit and only for the author; reports never
// unpublish; moderator decisions only for admins, on the state they saw, with the decider recorded.

let database: TestDatabase;

beforeAll(async () => {
  database = await createTestDatabase();
});

afterAll(async () => {
  await database?.drop();
});

async function newActor(role: "user" | "admin" = "user"): Promise<Actor> {
  const key = Buffer.concat([Buffer.from([0x02]), randomBytes(32)]);
  const [row] = await database.owner<[{ id: string }]>`
    insert into app_private.accounts (public_key, role) values (${key}, ${role}) returning id
  `;
  return { kind: "account", accountId: row.id as AccountId, sessionId: randomUUID() as SessionId, role };
}

const fixed = (raw: unknown) => ({ review: async () => raw });
const verdict = (decision: "publish" | "reject" | "hold", rule_ids: string[] = []) => ({
  decision,
  rule_ids,
  certainty: decision === "reject" ? "certain" : null,
  reason: "r",
  user_message: "m",
});

async function postWith(decision: "publish" | "reject" | "hold", owner?: Actor) {
  const author = owner ?? (await newActor());
  const result = await createPost(database.runtime, author, { body: `本文 ${randomUUID()}`, language: "ja", requestKey: randomUUID() }, {
    provider: fixed(verdict(decision, decision === "reject" ? ["off_purpose"] : [])),
  });
  if (!result.ok) throw new Error(result.error.code);
  return { author, post: result.value.post };
}

const statusOf = async (id: string) =>
  (await database.owner<[{ status: string }]>`select status from app_private.posts where id = ${id}`)[0].status;

describe("thank-yous", () => {
  it("needs a session and a published post", async () => {
    const { post } = await postWith("publish");
    expect(await sendThanks(database.runtime, { kind: "anonymous" }, post.id, "thanks")).toEqual({ ok: false, error: { code: "unauthenticated" } });
    const { post: held } = await postWith("hold");
    expect(await sendThanks(database.runtime, await newActor(), held.id, "thanks")).toEqual({ ok: false, error: { code: "not_found" } });
  });

  it("allows one per reader and post by default, also under concurrency, and more when the limit is raised", async () => {
    const { post } = await postWith("publish");
    const reader = await newActor();
    const results = await Promise.all(["thanks", "warm", "reached", "memorable"].map((code) => sendThanks(database.runtime, reader, post.id, code as "thanks")));
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(results.filter((result) => !result.ok && result.error.code === "conflict")).toHaveLength(3);

    const admin = await newActor("admin");
    await updateSettings(database.runtime, admin, { postPointLimit: 30, appreciationLimitPerPost: 2 });
    try {
      expect((await sendThanks(database.runtime, reader, post.id, "warm")).ok).toBe(true);
      expect((await sendThanks(database.runtime, reader, post.id, "warm")).ok).toBe(false);
    } finally {
      await updateSettings(database.runtime, admin, { postPointLimit: 30, appreciationLimitPerPost: 1 });
    }
  });

  it("reach only the author, grouped without senders or counts", async () => {
    const { author, post } = await postWith("publish");
    for (const code of ["thanks", "thanks", "reached"] as const) {
      expect((await sendThanks(database.runtime, await newActor(), post.id, code)).ok).toBe(true);
    }
    const inbox = await thanksInbox(database.runtime, author);
    expect(inbox.ok && inbox.value).toEqual([{ postId: post.id, body: post.body, reactions: ["reached", "thanks"] }]);
    const stranger = await thanksInbox(database.runtime, await newActor());
    expect(stranger.ok && stranger.value).toEqual([]);
    for (const item of await publicFeed(database.runtime)) expect(Object.keys(item)).not.toContain("reactions");
  });
});

describe("reports", () => {
  it("are recorded once per open report and never change the post", async () => {
    const { post } = await postWith("publish");
    const reader = await newActor();
    expect(await reportPost(database.runtime, reader, post.id, "advertising")).toEqual({ ok: true, value: undefined });
    expect(await reportPost(database.runtime, reader, post.id, "other")).toEqual({ ok: true, value: undefined });
    for (let i = 0; i < 5; i += 1) await reportPost(database.runtime, await newActor(), post.id, "inappropriate");
    expect(await statusOf(post.id)).toBe("published");
    const [{ n }] = await database.owner<[{ n: number }]>`select count(*)::int as n from app_private.reports where post_id = ${post.id}`;
    expect(n).toBe(6);
    expect(await reportPost(database.runtime, { kind: "anonymous" }, post.id, "other")).toEqual({ ok: false, error: { code: "unauthenticated" } });
  });

  it("are closed when the author deletes the post", async () => {
    const { author, post } = await postWith("publish");
    await reportPost(database.runtime, await newActor(), post.id, "other");
    await deletePost(database.runtime, author, post.id);
    const rows = await database.owner<{ status: string; resolution: string }[]>`select status, resolution from app_private.reports where post_id = ${post.id}`;
    expect(rows).toEqual([{ status: "resolved", resolution: "post_gone" }]);
  });
});

describe("moderator decisions", () => {
  it("are refused to anyone without the admin role, and change nothing", async () => {
    const { post } = await postWith("hold");
    for (const actor of [{ kind: "anonymous" } as Actor, await newActor()]) {
      const code = actor.kind === "anonymous" ? "unauthenticated" : "forbidden";
      expect(await decidePost(database.runtime, actor, post.id, { decision: "publish", revision: 1 })).toEqual({ ok: false, error: { code } });
      expect(await adminQueue(database.runtime, actor)).toEqual({ ok: false, error: { code } });
      expect(await updateSettings(database.runtime, actor, { postPointLimit: 100, appreciationLimitPerPost: 5 })).toEqual({ ok: false, error: { code } });
      expect(await addRuleVersion(database.runtime, actor, { policy: {}, examples: [] })).toEqual({ ok: false, error: { code } });
      expect(await ruleCatalog(database.runtime, actor)).toEqual({ ok: false, error: { code } });
    }
    expect(await statusOf(post.id)).toBe("held");
  });

  it("publish or reject a held post with the decider recorded, and only once", async () => {
    const admin = await newActor("admin");
    const { post } = await postWith("hold");
    const queue = await adminQueue(database.runtime, admin);
    expect(queue.ok && queue.value.held.find((item) => item.postId === post.id)).toMatchObject({ body: post.body, policyVersion: 1, appealed: false });

    expect(await decidePost(database.runtime, admin, post.id, { decision: "publish", revision: 1 })).toEqual({ ok: true, value: undefined });
    expect(await statusOf(post.id)).toBe("published");
    const [review] = await database.owner<[{ source: string; decided_by: string }]>`
      select source, decided_by from app_private.post_reviews where post_id = ${post.id} and source = 'admin'
    `;
    expect(review).toEqual({ source: "admin", decided_by: admin.kind === "account" ? admin.accountId : "" });
    // A second moderator acting on the stale view gets a conflict and changes nothing.
    expect(await decidePost(database.runtime, await newActor("admin"), post.id, { decision: "reject", revision: 1, ruleIds: ["attack"] })).toEqual({
      ok: false,
      error: { code: "conflict" },
    });
    expect(await statusOf(post.id)).toBe("published");
  });

  it("decide an appeal: the history shows the AI rejection and the appeal", async () => {
    const admin = await newActor("admin");
    const { author, post } = await postWith("reject");
    await appealPost(database.runtime, author, post.id);
    const queue = await adminQueue(database.runtime, admin);
    const item = queue.ok ? queue.value.held.find((entry) => entry.postId === post.id) : undefined;
    expect(item?.appealed).toBe(true);
    expect(item?.history.map((row) => row.source)).toEqual(["ai", "appeal"]);
    expect(await decidePost(database.runtime, admin, post.id, { decision: "reject", revision: 1, ruleIds: ["no_such_rule"] })).toEqual({
      ok: false,
      error: { code: "validation_failed" },
    });
    expect(await statusOf(post.id)).toBe("held");
    expect((await decidePost(database.runtime, admin, post.id, { decision: "reject", revision: 1, ruleIds: ["off_purpose"], message: "目的に合いません" })).ok).toBe(true);
    expect(await statusOf(post.id)).toBe("rejected");
  });

  it("offer no appeal of a moderator's rejection, and accept no report on a post that is not published", async () => {
    const admin = await newActor("admin");
    const { author, post } = await postWith("hold");
    expect((await decidePost(database.runtime, admin, post.id, { decision: "reject", revision: 1, ruleIds: ["off_purpose"] })).ok).toBe(true);
    expect(await appealPost(database.runtime, author, post.id)).toEqual({ ok: false, error: { code: "conflict" } });
    expect(await statusOf(post.id)).toBe("rejected");
    expect(await reportPost(database.runtime, await newActor(), post.id, "other")).toEqual({ ok: false, error: { code: "not_found" } });
    const reports = await database.owner`select 1 from app_private.reports where post_id = ${post.id}`;
    expect(reports).toHaveLength(0);
  });

  it("refuse a decision made on an earlier revision of a post held again", async () => {
    const admin = await newActor("admin");
    const { author, post } = await postWith("hold");
    // Moderator A rejects revision 1; the author rewrites it and the new revision is held again.
    expect((await decidePost(database.runtime, admin, post.id, { decision: "reject", revision: 1, ruleIds: ["off_purpose"] })).ok).toBe(true);
    const revised = await revisePost(database.runtime, author, post.id, { body: `書き直し ${randomUUID()}` }, { provider: fixed(verdict("hold")) });
    expect(revised.ok && revised.value.status).toBe("held");
    // Moderator B still has revision 1 on screen: publishing it is stale and changes nothing.
    expect(await decidePost(database.runtime, await newActor("admin"), post.id, { decision: "publish", revision: 1 })).toEqual({ ok: false, error: { code: "conflict" } });
    expect(await statusOf(post.id)).toBe("held");
    const queue = await adminQueue(database.runtime, admin);
    const item = queue.ok ? queue.value.held.find((entry) => entry.postId === post.id) : undefined;
    expect(item?.revision).toBe(2);
    expect(item?.history.map((row) => [row.revision, row.policyVersion])).toEqual([[1, 1], [1, 1], [2, 1]]);
    expect((await decidePost(database.runtime, admin, post.id, { decision: "publish", revision: 2 })).ok).toBe(true);
  });

  it("let keep and unpublish of one report race: exactly one decides, consistently", async () => {
    const admin = await newActor("admin");
    const { post } = await postWith("publish");
    await reportPost(database.runtime, await newActor(), post.id, "other");
    const queue = await adminQueue(database.runtime, admin);
    const report = queue.ok ? queue.value.reports.find((entry) => entry.postId === post.id) : undefined;
    if (!report) throw new Error("report");
    expect(report.history.map((row) => row.source)).toEqual(["ai"]);
    const [kept, unpublished] = await Promise.all([
      resolveReport(database.runtime, admin, report.reportId, "kept"),
      resolveReport(database.runtime, await newActor("admin"), report.reportId, "unpublished"),
    ]);
    expect([kept.ok, unpublished.ok].filter(Boolean)).toHaveLength(1);
    const [row] = await database.owner<[{ resolution: string }]>`select resolution from app_private.reports where id = ${report.reportId}`;
    expect([row.resolution, await statusOf(post.id)]).toEqual(kept.ok ? ["kept", "published"] : ["unpublished", "unpublished"]);
  });

  it("only unpublish a published post when asked; a report can be kept or lead to unpublishing", async () => {
    const admin = await newActor("admin");
    const { post } = await postWith("publish");
    await reportPost(database.runtime, await newActor(), post.id, "advertising");
    await reportPost(database.runtime, await newActor(), post.id, "other");
    const queue = await adminQueue(database.runtime, admin);
    const reports = queue.ok ? queue.value.reports.filter((report) => report.postId === post.id) : [];
    expect(reports).toHaveLength(2);

    expect((await resolveReport(database.runtime, admin, reports[0]!.reportId, "kept")).ok).toBe(true);
    expect(await statusOf(post.id)).toBe("published");
    expect(await resolveReport(database.runtime, admin, reports[0]!.reportId, "unpublished")).toEqual({ ok: false, error: { code: "conflict" } });

    expect((await resolveReport(database.runtime, admin, reports[1]!.reportId, "unpublished")).ok).toBe(true);
    expect(await statusOf(post.id)).toBe("unpublished");
    const open = await database.owner`select 1 from app_private.reports where post_id = ${post.id} and status = 'pending'`;
    expect(open).toHaveLength(0);
    expect((await publicFeed(database.runtime)).map((item) => item.id)).not.toContain(post.id);
  });
});

describe("settings and rule versions", () => {
  it("change within bounds only", async () => {
    const admin = await newActor("admin");
    expect(await getSettings(database.runtime, admin)).toEqual({ ok: true, value: { postPointLimit: 30, appreciationLimitPerPost: 1 } });
    for (const bad of [{ postPointLimit: 334, appreciationLimitPerPost: 1 }, { postPointLimit: 0, appreciationLimitPerPost: 1 }, { postPointLimit: 30, appreciationLimitPerPost: 11 }]) {
      expect(await updateSettings(database.runtime, admin, bad)).toEqual({ ok: false, error: { code: "validation_failed" } });
    }
    expect((await updateSettings(database.runtime, admin, { postPointLimit: 40, appreciationLimitPerPost: 1 })).ok).toBe(true);
    await updateSettings(database.runtime, admin, { postPointLimit: 30, appreciationLimitPerPost: 1 });
  });

  it("add a version that becomes active while posts keep their pinned version", async () => {
    const admin = await newActor("admin");
    const { post } = await postWith("hold");
    const { author: rejectedAuthor, post: rejected } = await postWith("reject");
    const [v1] = await database.owner<[{ policy: unknown; examples: unknown }]>`select policy, examples from app_private.moderation_rules where version = 1`;
    const policy = { ...(v1.policy as object), rules: [...(v1.policy as { rules: object[] }).rules, { id: "spam", ja: "スパム", en: "Spam" }] };
    expect(await addRuleVersion(database.runtime, admin, { policy, examples: v1.examples })).toEqual({ ok: true, value: { version: 2 } });
    expect(await addRuleVersion(database.runtime, admin, { policy: { rules: [] }, examples: [] })).toEqual({ ok: false, error: { code: "validation_failed" } });
    const active = await database.owner<{ version: number; status: string }[]>`select version, status from app_private.moderation_rules order by version`;
    expect(active).toEqual([{ version: 1, status: "retired" }, { version: 2, status: "active" }]);
    // The owner still sees the rejection with the version it was decided under, not the new one.
    const own = await ownPosts(database.runtime, rejectedAuthor, null);
    expect(own.ok && own.value.items.find((item) => item.id === rejected.id)?.review?.policyVersion).toBe(1);
    // The screen offers each held post the rules of its own version and starts edits from the active one.
    const catalog = await ruleCatalog(database.runtime, admin);
    expect(catalog.ok && catalog.value.active.version).toBe(2);
    expect(catalog.ok && catalog.value.rulesByVersion[1]?.some((rule) => rule.id === "spam")).toBe(false);
    expect(catalog.ok && catalog.value.rulesByVersion[2]?.some((rule) => rule.id === "spam")).toBe(true);
    // The held post was reviewed under v1, which has no "spam": rejecting with it is refused.
    expect(await decidePost(database.runtime, admin, post.id, { decision: "reject", revision: 1, ruleIds: ["spam"] })).toEqual({ ok: false, error: { code: "validation_failed" } });
    await expect(database.runtime`update app_private.moderation_rules set policy = '{}' where version = 1`).rejects.toMatchObject({ code: "42501" });
  });
});
