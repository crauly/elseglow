// Usage: SEED_DATABASE_URL=<app_runtime URL> SEED_SESSION_TOKEN=<session cookie value> npm run db:seed-demo
// The review uses MODERATION_PROVIDER as the app does (unset: every post stays `reviewing`).
// Prints one line per entry with its outcome; never the token or the URL.
import postgres from "postgres";
import { RUNTIME_DB_OPTIONS } from "@/server/db/client";
import { providerFromEnv } from "@/server/moderation/provider";
import { seedDemoPosts } from "./seed-demo";

async function main(): Promise<void> {
  const url = process.env.SEED_DATABASE_URL;
  const token = process.env.SEED_SESSION_TOKEN;
  if (!url || !token) {
    throw new Error("Usage: SEED_DATABASE_URL=<app_runtime URL> SEED_SESSION_TOKEN=<session> npm run db:seed-demo");
  }
  const sql = postgres(url, { ...RUNTIME_DB_OPTIONS, max: 1 });
  try {
    const outcomes = await seedDemoPosts(sql, token, providerFromEnv(process.env));
    for (const outcome of outcomes) {
      console.log(
        "error" in outcome
          ? `${outcome.requestKey} error: ${outcome.error}`
          : `${outcome.requestKey} ${outcome.created ? "created" : "existing"}: ${outcome.status}`,
      );
    }
    if (outcomes.some((outcome) => "error" in outcome)) process.exitCode = 1;
  } finally {
    await sql.end();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
