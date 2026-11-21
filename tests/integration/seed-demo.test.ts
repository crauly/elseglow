import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { demoSeedEntries, seedDemoPosts, SeedError, seedProviderFromEnv } from "../../db/seed-demo";
import { issueChallenge, verifyChallenge } from "@/server/services/auth";
import { localFakeProvider, unconfiguredProvider } from "@/server/moderation/provider";
import { deletePost, FEED_BATCH_SIZE, publicFeed } from "@/server/services/posts";
import { resolveActor } from "@/server/services/authorization";
import { generateKeyPair } from "@/shared/auth/keys";
import { signAuthMessage } from "@/shared/auth/signing";
import { BACKGROUND_IDS } from "@/shared/posts/backgrounds";
import { createTestDatabase, type TestDatabase } from "./test-database";

// The demo seed is a normal submission by a signed-in owner: same checks, same review, no other
// way to publish, and idempotent through the fixed request keys.
const ORIGIN = "https://elseglow.example";
let database: TestDatabase;

beforeAll(async () => {
  database = await createTestDatabase();
});

afterAll(async () => {
  await database?.drop();
});

async function signedIn(): Promise<{ accountId: string; sessionToken: string }> {
  const keys = generateKeyPair();
  const issued = await issueChallenge(database.runtime, { purpose: "register", publicKey: keys.publicKey });
  if (!issued.ok) throw new Error("challenge");
  const signature = signAuthMessage(keys.secretKey, {
    origin: ORIGIN,
    purpose: "register",
    challengeId: issued.value.challengeId,
    nonce: issued.value.nonce,
    expiresAtMs: issued.value.expiresAtMs,
  });
  const result = await verifyChallenge(
    database.runtime,
    { challengeId: issued.value.challengeId, nonce: issued.value.nonce, publicKey: keys.publicKey, signature },
    ORIGIN,
  );
  if (!result.ok) throw new Error("register");
  return result.value;
}

const postsOf = (ownerId: string) =>
  database.owner<{ status: string; requestKey: string }[]>`
    select status, request_key::text as "requestKey" from app_private.posts where owner_id = ${ownerId}
  `;

describe("demo seed data", () => {
  it("has at least 5 entries in ja and en, covering all 6 backgrounds", () => {
    const entries = demoSeedEntries();
    expect(entries.length).toBeGreaterThanOrEqual(5);
    expect(new Set(entries.map((entry) => entry.language))).toEqual(new Set(["ja", "en"]));
    expect(new Set(entries.map((entry) => entry.backgroundId))).toEqual(new Set(BACKGROUND_IDS));
  });
});

describe("seedProviderFromEnv", () => {
  it.each([{}, { MODERATION_PROVIDER: "local-fake" }, { MODERATION_PROVIDER: "Gemini" }, { MODERATION_PROVIDER: "" }])(
    "refuses %j before any write",
    (env) => {
      expect(() => seedProviderFromEnv({ ...env, GEMINI_API_KEY: "test-key" })).toThrow(SeedError);
    },
  );

  it("refuses gemini without a key", () => {
    expect(() => seedProviderFromEnv({ MODERATION_PROVIDER: "gemini" })).toThrow(SeedError);
  });

  it("accepts gemini with a key", () => {
    expect(typeof seedProviderFromEnv({ MODERATION_PROVIDER: "gemini", GEMINI_API_KEY: "test-key" }).review).toBe("function");
  });
});

describe("seedDemoPosts", () => {
  it("submits every entry as the owner, published only by the review, and shows them in the normal feed", async () => {
    const owner = await signedIn();
    const outcomes = await seedDemoPosts(database.runtime, owner.sessionToken, localFakeProvider);
    expect(outcomes.every((outcome) => "created" in outcome && outcome.created && outcome.status === "published")).toBe(true);
    const rows = await postsOf(owner.accountId);
    expect(rows).toHaveLength(demoSeedEntries().length);
    const reviews = await database.owner<{ source: string; decision: string }[]>`
      select source, decision from app_private.post_reviews r join app_private.posts p on p.id = r.post_id
      where p.owner_id = ${owner.accountId}
    `;
    expect(reviews).toHaveLength(rows.length);
    expect(reviews.every((review) => review.source === "ai" && review.decision === "publish")).toBe(true);
    const feed = await publicFeed(database.runtime);
    // The feed returns one random batch, not every post.
    const seeded = new Set(demoSeedEntries().map((entry) => entry.body));
    expect(feed).toHaveLength(Math.min(FEED_BATCH_SIZE, seeded.size));
    expect(new Set(feed.map((item) => item.body)).size).toBe(feed.length);
    expect(feed.every((item) => seeded.has(item.body))).toBe(true);
    expect(Object.keys(feed[0] ?? {}).sort()).toEqual(["backgroundId", "body", "id", "language"]);
  });

  it("creates nothing on a rerun and does not bring back a post the owner deleted", async () => {
    const owner = await signedIn();
    await seedDemoPosts(database.runtime, owner.sessionToken, localFakeProvider);
    const [first] = await database.owner<[{ id: string }]>`
      select id from app_private.posts where owner_id = ${owner.accountId} limit 1
    `;
    const actor = await resolveActor(database.runtime, owner.sessionToken);
    expect((await deletePost(database.runtime, actor, first.id)).ok).toBe(true);
    const rerun = await seedDemoPosts(database.runtime, owner.sessionToken, localFakeProvider);
    expect(rerun.filter((outcome) => "created" in outcome && outcome.created)).toEqual([]);
    expect(rerun.filter((outcome) => "error" in outcome)).toHaveLength(1);
    const rows = await postsOf(owner.accountId);
    expect(rows).toHaveLength(demoSeedEntries().length);
    expect(rows.filter((row) => row.status === "deleted")).toHaveLength(1);
  });

  it("keeps posts reviewing without a provider, and a rerun resumes their review", async () => {
    const owner = await signedIn();
    const pending = await seedDemoPosts(database.runtime, owner.sessionToken, unconfiguredProvider);
    expect(pending.every((outcome) => "status" in outcome && outcome.status === "reviewing")).toBe(true);
    const resumed = await seedDemoPosts(database.runtime, owner.sessionToken, localFakeProvider);
    expect(resumed.every((outcome) => "status" in outcome && !outcome.created && outcome.status === "published")).toBe(true);
    expect(await postsOf(owner.accountId)).toHaveLength(demoSeedEntries().length);
  });

  it("refuses an invalid session and a role other than app_runtime, changing nothing", async () => {
    const owner = await signedIn();
    await expect(seedDemoPosts(database.runtime, "not-a-session", localFakeProvider)).rejects.toBeInstanceOf(SeedError);
    await expect(seedDemoPosts(database.owner, owner.sessionToken, localFakeProvider)).rejects.toBeInstanceOf(SeedError);
    expect(await postsOf(owner.accountId)).toEqual([]);
  });

  it("applies the same format checks as the app", async () => {
    const owner = await signedIn();
    const [entry] = demoSeedEntries();
    if (!entry) throw new Error("no entries");
    const outcomes = await seedDemoPosts(database.runtime, owner.sessionToken, localFakeProvider, [
      { ...entry, body: "https://example.com を見て" },
    ]);
    expect(outcomes).toEqual([{ requestKey: entry.requestKey, error: "validation_failed" }]);
    expect(await postsOf(owner.accountId)).toEqual([]);
  });
});
