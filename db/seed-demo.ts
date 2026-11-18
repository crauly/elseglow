// Operator-only demo seed: submits the posts in db/seeds/demo-posts.json as one signed-in account,
// through the same createPost service as the app (session, format and point checks, `reviewing`,
// AI review). Nothing is published unless the review publishes it; a held post waits for an admin.
// Each entry has a fixed request key, so a rerun creates nothing new (UNIQUE(owner_id, request_key))
// and only resumes reviews that did not finish. It is never run by migrations, the build or CI.
// Run it with `npm run db:seed-demo` (db/seed-demo-cli.ts, docs/database.md "Demo seed").
import type { Sql } from "postgres";
import { z } from "zod";
import { geminiConfigFromEnv } from "@/server/ai/gemini";
import { geminiModerationProvider, type ModerationProvider } from "@/server/moderation/provider";
import { resolveActor } from "@/server/services/authorization";
import { createPost } from "@/server/services/posts";
import { LANGUAGES, type PostStatus } from "@/shared/posts/api";
import { isBackgroundId } from "@/shared/posts/backgrounds";
import demoPosts from "./seeds/demo-posts.json";

export class SeedError extends Error {}

const seedSchema = z
  .array(
    z.strictObject({
      requestKey: z.uuid(),
      language: z.enum(LANGUAGES),
      backgroundId: z.string().refine(isBackgroundId, "unknown background"),
      body: z.string().min(1),
    }),
  )
  .min(1)
  .refine((items) => new Set(items.map((item) => item.requestKey)).size === items.length, "duplicate request key");

export type SeedEntry = z.infer<typeof seedSchema>[number];
export type SeedOutcome = { requestKey: string; created: boolean; status: PostStatus } | { requestKey: string; error: string };

/**
 * The review for the seed CLI: Gemini only, chosen explicitly. Unset, `local-fake` or any other
 * value is refused, so a seed run never publishes through the local stand-in. Called before the
 * CLI opens a connection; the app keeps using providerFromEnv unchanged.
 */
export function seedProviderFromEnv(env: Record<string, string | undefined>): ModerationProvider {
  if (env.MODERATION_PROVIDER !== "gemini") {
    throw new SeedError("The seed requires MODERATION_PROVIDER=gemini. Nothing changed.");
  }
  try {
    return geminiModerationProvider(geminiConfigFromEnv(env));
  } catch (error) {
    throw new SeedError(`${error instanceof Error ? error.message : "Gemini is not configured"}. Nothing changed.`);
  }
}

export function demoSeedEntries(): SeedEntry[] {
  return seedSchema.parse(demoPosts);
}

/**
 * `sql` must be the app_runtime connection, so the seed can do only what the app can.
 * The owner is the account of a live session (normal sign-up and sign-in); no account is created.
 */
export async function seedDemoPosts(
  sql: Sql,
  sessionToken: string,
  provider: ModerationProvider,
  entries: SeedEntry[] = demoSeedEntries(),
): Promise<SeedOutcome[]> {
  const [role] = await sql<[{ user: string }]>`select current_user as "user"`;
  if (role?.user !== "app_runtime") {
    throw new SeedError("Connect as app_runtime (the app's runtime role), not as another role. Nothing changed.");
  }
  const actor = await resolveActor(sql, sessionToken);
  if (actor.kind !== "account") {
    throw new SeedError("The session is not valid (expired, revoked or unknown). Sign in again. Nothing changed.");
  }
  const outcomes: SeedOutcome[] = [];
  // Sequential on purpose: each entry is one submission with its own review call.
  for (const entry of entries) {
    const result = await createPost(sql, actor, entry, { provider });
    outcomes.push(
      result.ok
        ? { requestKey: entry.requestKey, created: result.value.created, status: result.value.post.status }
        : { requestKey: entry.requestKey, error: result.error.code },
    );
  }
  return outcomes;
}
