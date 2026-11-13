// Usage (read-only; one READ ONLY transaction, prints JSON, exit 1 when not ok):
//   MIGRATION_DATABASE_URL=... npm run db:verify-shared -- --outside-only
//     Before migrating: the fingerprint to compare later, and whether app_runtime already exists
//     (it must not, so that an unrelated role with that name is never reused).
//   MIGRATION_DATABASE_URL=... npm run db:verify-shared [-- --exposed-schemas-confirmed]
//     After migrating: every check. Pass --exposed-schemas-confirmed only after checking
//     Dashboard > Data API > Exposed schemas yourself, when the setting is not visible in the database.
// The fingerprint covers OUTSIDE_COVERAGE in db/verify-shared.ts, not every property of the database.
import postgres from "postgres";
import { fingerprint, OUTSIDE_COVERAGE, outsideSnapshot, runtimeRoleExists, verifySharedDatabase } from "./verify-shared";

async function main(): Promise<void> {
  const url = process.env.MIGRATION_DATABASE_URL;
  if (!url) throw new Error("MIGRATION_DATABASE_URL is not set.");
  const sql = postgres(url, { max: 1, prepare: false, onnotice: () => {} });
  try {
    if (process.argv.includes("--outside-only")) {
      const report = await sql.begin("read only", async (tx) => ({
        outsideFingerprint: fingerprint(await outsideSnapshot(tx)),
        appRuntimeExists: await runtimeRoleExists(tx),
        coverage: OUTSIDE_COVERAGE,
      }));
      process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
      return;
    }
    const report = await verifySharedDatabase(sql, { exposedSchemasConfirmed: process.argv.includes("--exposed-schemas-confirmed") });
    process.stdout.write(`${JSON.stringify({ ...report, coverage: OUTSIDE_COVERAGE }, null, 2)}\n`);
    if (!report.ok) process.exitCode = 1;
  } finally {
    await sql.end();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
