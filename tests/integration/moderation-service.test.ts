import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AccountId, SessionId } from "@/server/domain/accounts";
import type { ReviewRequest } from "@/server/moderation/contract";
import { localFakeProvider, unconfiguredProvider, type ModerationProvider } from "@/server/moderation/provider";
import type { Actor } from "@/server/services/authorization";
import { createPost, deletePost, ownPosts, publicFeed } from "@/server/services/posts";
import { appealPost, retryReview, revisePost, runReview } from "@/server/services/review";
import { createTestDatabase, type TestDatabase } from "./test-database";

// Step D acceptance: format checks before storage, AI result applied only to the same post,
// revision and attempt; failures never publish; late answers never override deletion, revision
// or an admin decision; retry, revision and appeal paths (TD v0.2 §3–5, TD v0.4 §3).

let database: TestDatabase;

beforeAll(async () => {
  database = await createTestDatabase();
});

afterAll(async () => {
  await database?.drop();
});

async function newActor(): Promise<Actor> {
  const key = Buffer.concat([Buffer.from([0x02]), randomBytes(32)]);
  const [row] = await database.owner<[{ id: string }]>`
    insert into app_private.accounts (public_key) values (${key}) returning id
  `;
  return { kind: "account", accountId: row.id as AccountId, sessionId: randomUUID() as SessionId, role: "user" };
}

const input = (body: string) => ({ body, language: "ja" as const, requestKey: randomUUID() });

const answer = (decision: "publish" | "reject" | "hold", rule_ids: string[] = [], certainty: "certain" | "presumed" | null = decision === "reject" ? "certain" : null) => ({
  decision,
  rule_ids,
  certainty,
  reason: `${decision} reason`,
  user_message: `${decision} message`,
});

const fixed = (raw: unknown): ModerationProvider => ({ review: async () => raw });
const failing: ModerationProvider = {
  review: async () => {
    throw new Error("provider down");
  },
};

/**
 * A provider whose answers the test releases by hand, to model a slow AI call. `waitForCalls(n)` resolves once n reviews
 * reached the provider, so tests never guess how long the code under test takes to get there.
 */
function deferred() {
  const calls: { request: ReviewRequest; resolve: (value: unknown) => void }[] = [];
  const waiters: { count: number; resolve: () => void }[] = [];
  const provider: ModerationProvider = {
    review: (request) =>
      new Promise((resolve) => {
        calls.push({ request, resolve });
        for (const waiter of waiters.filter((entry) => calls.length >= entry.count)) waiter.resolve();
      }),
  };
  const waitForCalls = (count: number) =>
    calls.length >= count ? Promise.resolve() : new Promise<void>((resolve) => waiters.push({ count, resolve }));
  return { provider, calls, waitForCalls };
}

async function create(actor: Actor, body: string, provider: ModerationProvider) {
  const result = await createPost(database.runtime, actor, input(body), { provider });
  if (!result.ok) throw new Error(result.error.code);
  return result.value.post;
}

const statusOf = async (id: string) =>
  (await database.owner<[{ status: string }]>`select status from app_private.posts where id = ${id}`)[0].status;

const reviewsOf = (id: string) =>
  database.owner<{ source: string; decision: string; rule_ids: string[]; revision: number; policy_version: number | null }[]>`
    select source, decision, rule_ids, revision, policy_version from app_private.post_reviews where post_id = ${id} order by created_at
  `;

/** Inserts a reviewing post directly, so a test can drive the review step by step. */
async function reviewingPost(actor: Actor, body = "本文"): Promise<string> {
  const result = await createPost(database.runtime, actor, input(body), { provider: failing });
  if (!result.ok) throw new Error(result.error.code);
  return result.value.post.id;
}

describe("format checks before anything is stored", () => {
  it.each([
    ["emoji", "うれしい😊", ["format_emoji"]],
    ["kaomoji", "やった(^_^)", ["format_kaomoji"]],
    ["a link", "見て https://example.com", ["format_link"]],
  ])("refuses %s with the rule ids and stores nothing", async (_label, body, rules) => {
    const actor = await newActor();
    const result = await createPost(database.runtime, actor, input(body), { provider: localFakeProvider });
    expect(result).toEqual({ ok: false, error: { code: "validation_failed", rules } });
    const history = await ownPosts(database.runtime, actor, null);
    expect(history.ok && history.value.items).toEqual([]);
  });
});

describe("review outcomes", () => {
  it("publishes only when the AI publishes, and records the decision under the pinned version", async () => {
    const actor = await newActor();
    const post = await create(actor, "朝の光がきれい", fixed(answer("publish")));
    expect(post).toMatchObject({ status: "published", review: { source: "ai", decision: "publish" }, reviewInProgress: false });
    expect(await reviewsOf(post.id)).toEqual([{ source: "ai", decision: "publish", rule_ids: [], revision: 1, policy_version: 1 }]);
  });

  it("rejects with the criteria and the explanation for the owner", async () => {
    const actor = await newActor();
    const post = await create(actor, "相談に乗って", fixed(answer("reject", ["off_purpose"], "presumed")));
    expect(post).toMatchObject({
      status: "rejected",
      body: "相談に乗って",
      review: { decision: "reject", ruleIds: ["off_purpose"], certainty: "presumed", message: "reject message" },
    });
  });

  it("holds for a moderator", async () => {
    const actor = await newActor();
    expect((await create(actor, "迷う文", fixed(answer("hold")))).status).toBe("held");
  });

  it.each([
    ["a provider error", failing],
    ["no configured provider", unconfiguredProvider],
    ["malformed output", fixed("not json")],
    ["an unknown decision", fixed({ ...answer("publish"), decision: "approve" })],
    ["an unknown rule id", fixed(answer("reject", ["spam"]))],
    ["a rejection without a rule", fixed(answer("reject"))],
    ["a rejection without certainty", fixed(answer("reject", ["attack"], null))],
    ["extra fields such as a status", fixed({ ...answer("publish"), status: "published" })],
    ["a timeout", { review: () => new Promise(() => {}) } satisfies ModerationProvider],
  ])("keeps the post reviewing, unpublished and unrecorded on %s", async (_label, provider) => {
    const actor = await newActor();
    const result = await createPost(database.runtime, actor, input("本文は残る"), { provider, timeoutMs: 50 });
    if (!result.ok) throw new Error(result.error.code);
    expect(result.value.post).toMatchObject({ status: "reviewing", body: "本文は残る", review: null, reviewInProgress: false });
    expect(await reviewsOf(result.value.post.id)).toEqual([]);
    expect((await publicFeed(database.runtime)).map((item) => item.id)).not.toContain(result.value.post.id);
  });

  it("sends the AI only the text, its language and the pinned rules", async () => {
    const actor = await newActor();
    const slow = deferred();
    const pending = createPost(database.runtime, actor, input("空がきれい"), { provider: slow.provider });
    await slow.waitForCalls(1);
    const call = slow.calls[0];
    expect(call?.request.body).toBe("空がきれい");
    expect(Object.keys(call?.request ?? {}).sort()).toEqual(["body", "language", "policy"]);
    expect(JSON.stringify(call?.request)).not.toContain(actor.kind === "account" ? actor.accountId : "x");
    call?.resolve(answer("publish"));
    await pending;
  });
});

describe("an empty author message (seen live with Gemini)", () => {
  it("publishes with the message stored as null, and the owner view shows no message", async () => {
    const actor = await newActor();
    const post = await create(actor, "空がきれいだった", fixed({ ...answer("publish"), user_message: "" }));
    expect(post.status).toBe("published");
    const [row] = await database.owner<[{ user_message: string | null }]>`
      select user_message from app_private.post_reviews where post_id = ${post.id}
    `;
    expect(row.user_message).toBeNull();
    const own = await ownPosts(database.runtime, actor, null);
    expect(own.ok && own.value.items.find((item) => item.id === post.id)?.review?.message).toBeNull();
  });

  it("keeps a rejection without a message reviewing, so the author always gets an explanation", async () => {
    const actor = await newActor();
    const post = await create(actor, "誰か相談に乗って", fixed({ ...answer("reject", ["off_purpose"]), user_message: "" }));
    expect(post.status).toBe("reviewing");
    expect(await reviewsOf(post.id)).toEqual([]);
  });
});

describe("races and late answers", () => {
  it("lets only one of concurrent reviews apply a result", async () => {
    const actor = await newActor();
    const id = await reviewingPost(actor);
    const slow = deferred();
    const attempts = [runReview(database.runtime, id, { provider: slow.provider }), runReview(database.runtime, id, { provider: slow.provider })];
    await slow.waitForCalls(1);
    await Promise.race(attempts);
    expect(slow.calls).toHaveLength(1);
    slow.calls[0]?.resolve(answer("publish"));
    await Promise.all(attempts);
    expect(await statusOf(id)).toBe("published");
    expect(await reviewsOf(id)).toHaveLength(1);
  });

  it("drops a late answer after the owner deleted the post", async () => {
    const actor = await newActor();
    const id = await reviewingPost(actor);
    const slow = deferred();
    const attempt = runReview(database.runtime, id, { provider: slow.provider });
    await slow.waitForCalls(1);
    expect((await deletePost(database.runtime, actor, id)).ok).toBe(true);
    slow.calls[0]?.resolve(answer("publish"));
    await attempt;
    expect(await statusOf(id)).toBe("deleted");
    expect(await reviewsOf(id)).toEqual([]);
  });

  it("drops a late answer for an old revision", async () => {
    const actor = await newActor();
    const id = await reviewingPost(actor, "相談したい");
    // Attempt A on revision 1 is slow; its lease expires and attempt B rejects.
    const slow = deferred();
    const stale = runReview(database.runtime, id, { provider: slow.provider });
    await slow.waitForCalls(1);
    await database.owner`update app_private.posts set review_lease_until = now() - interval '1 second' where id = ${id}`;
    await runReview(database.runtime, id, { provider: fixed(answer("reject", ["off_purpose"])) });
    // The owner revises: revision 2 is under review now.
    const revised = await revisePost(database.runtime, actor, id, { body: "新しい文" }, { provider: failing });
    expect(revised.ok && revised.value).toMatchObject({ status: "reviewing", body: "新しい文" });
    // Attempt A finally answers "publish" for the old text: it must not publish revision 2.
    slow.calls[0]?.resolve(answer("publish"));
    await stale;
    expect(await statusOf(id)).toBe("reviewing");
    expect((await reviewsOf(id)).map((row) => [row.revision, row.decision])).toEqual([[1, "reject"]]);
  });

  it("drops a late answer after a moderator decided (the post left reviewing)", async () => {
    const actor = await newActor();
    const id = await reviewingPost(actor);
    const slow = deferred();
    const attempt = runReview(database.runtime, id, { provider: slow.provider });
    await slow.waitForCalls(1);
    await database.owner`update app_private.posts set status = 'held', review_attempt_id = null, review_lease_until = null where id = ${id}`;
    slow.calls[0]?.resolve(answer("publish"));
    await attempt;
    expect(await statusOf(id)).toBe("held");
  });

  it("drops the answer of an attempt whose lease was taken over after it expired", async () => {
    const actor = await newActor();
    const id = await reviewingPost(actor);
    const slow = deferred();
    const first = runReview(database.runtime, id, { provider: slow.provider });
    await slow.waitForCalls(1);
    await database.owner`update app_private.posts set review_lease_until = now() - interval '1 second' where id = ${id}`;
    const second = runReview(database.runtime, id, { provider: slow.provider });
    await slow.waitForCalls(2);
    expect(slow.calls).toHaveLength(2);
    slow.calls[0]?.resolve(answer("publish"));
    await first;
    expect(await statusOf(id)).toBe("reviewing");
    slow.calls[1]?.resolve(answer("hold"));
    await second;
    expect(await statusOf(id)).toBe("held");
    expect((await reviewsOf(id)).map((row) => row.decision)).toEqual(["hold"]);
  });

  it("does not create a second post or review for a resubmission with the same key", async () => {
    const actor = await newActor();
    const request = input("同じ送信");
    const first = await createPost(database.runtime, actor, request, { provider: fixed(answer("publish")) });
    const again = await createPost(database.runtime, actor, request, { provider: fixed(answer("reject", ["attack"])) });
    expect(first.ok && again.ok && first.value.post.id === again.value.post.id).toBe(true);
    expect(again.ok && again.value.post.status).toBe("published");
    expect(first.ok && (await reviewsOf(first.value.post.id))).toHaveLength(1);
  });
});

describe("retry, revision and appeal", () => {
  it("retries an unfinished review for the owner only", async () => {
    const owner = await newActor();
    const other = await newActor();
    const id = await reviewingPost(owner);
    expect(await retryReview(database.runtime, other, id, { provider: fixed(answer("publish")) })).toEqual({
      ok: false,
      error: { code: "not_found" },
    });
    const retried = await retryReview(database.runtime, owner, id, { provider: fixed(answer("publish")) });
    expect(retried.ok && retried.value.status).toBe("published");
    expect(await retryReview(database.runtime, owner, id, { provider: fixed(answer("publish")) })).toEqual({
      ok: false,
      error: { code: "conflict" },
    });
  });

  it("does nothing while another attempt holds the lease", async () => {
    const owner = await newActor();
    const id = await reviewingPost(owner);
    const slow = deferred();
    const running = runReview(database.runtime, id, { provider: slow.provider });
    await slow.waitForCalls(1);
    const retried = await retryReview(database.runtime, owner, id, { provider: fixed(answer("reject", ["attack"])) });
    expect(retried.ok && retried.value).toMatchObject({ status: "reviewing", reviewInProgress: true });
    slow.calls[0]?.resolve(answer("publish"));
    await running;
    expect(await statusOf(id)).toBe("published");
  });

  it("revises only a rejected draft, as a new revision under the active rules, with format checks", async () => {
    const owner = await newActor();
    const post = await create(owner, "相談に乗って", fixed(answer("reject", ["off_purpose"])));
    expect(await revisePost(database.runtime, owner, post.id, { body: "見て😊" })).toEqual({
      ok: false,
      error: { code: "validation_failed", rules: ["format_emoji"] },
    });
    const revised = await revisePost(database.runtime, owner, post.id, { body: "夕焼けがきれいだった" }, { provider: fixed(answer("publish")) });
    expect(revised.ok && revised.value).toMatchObject({ status: "published", body: "夕焼けがきれいだった" });
    expect((await reviewsOf(post.id)).map((row) => [row.revision, row.decision])).toEqual([
      [1, "reject"],
      [2, "publish"],
    ]);
    expect(await revisePost(database.runtime, owner, post.id, { body: "もう一度" })).toEqual({ ok: false, error: { code: "conflict" } });
  });

  it("appeals a rejection once: held for a moderator, the AI reason kept, no revision while appealed", async () => {
    const owner = await newActor();
    const other = await newActor();
    const post = await create(owner, "相談したい", fixed(answer("reject", ["off_purpose"])));
    expect(await appealPost(database.runtime, other, post.id)).toEqual({ ok: false, error: { code: "not_found" } });

    const appealed = await appealPost(database.runtime, owner, post.id);
    expect(appealed.ok && appealed.value).toMatchObject({ status: "held", review: { decision: "reject", ruleIds: ["off_purpose"] } });
    expect(await appealPost(database.runtime, owner, post.id)).toEqual({ ok: false, error: { code: "conflict" } });
    expect(await revisePost(database.runtime, owner, post.id, { body: "書き直し" })).toEqual({ ok: false, error: { code: "conflict" } });
    expect((await reviewsOf(post.id)).map((row) => row.source)).toEqual(["ai", "appeal"]);
  });

  it("answers a second appeal on the same revision as a conflict, not a server error", async () => {
    const owner = await newActor();
    const post = await create(owner, "相談したい", fixed(answer("reject", ["off_purpose"])));
    expect((await appealPost(database.runtime, owner, post.id)).ok).toBe(true);
    // A moderator could put it back to rejected at the same revision (step E).
    await database.owner`update app_private.posts set status = 'rejected' where id = ${post.id}`;
    expect(await appealPost(database.runtime, owner, post.id)).toEqual({ ok: false, error: { code: "conflict" } });
    expect(await statusOf(post.id)).toBe("rejected");
  });

  it("cannot appeal anything but a rejection", async () => {
    const owner = await newActor();
    const published = await create(owner, "公開", fixed(answer("publish")));
    expect(await appealPost(database.runtime, owner, published.id)).toEqual({ ok: false, error: { code: "conflict" } });
  });

  it("erases review explanations when the owner deletes the post", async () => {
    const owner = await newActor();
    const post = await create(owner, "相談したい", fixed(answer("reject", ["off_purpose"])));
    await deletePost(database.runtime, owner, post.id);
    const rows = await database.owner<{ reason: string | null; user_message: string | null }[]>`
      select reason, user_message from app_private.post_reviews where post_id = ${post.id}
    `;
    expect(rows).toEqual([{ reason: null, user_message: null }]);
  });
});
