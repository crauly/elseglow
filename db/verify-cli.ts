// Usage: MIGRATION_DATABASE_URL=... npm run db:verify-shared
// Read-only: runs one READ ONLY transaction and prints a JSON report. Exit 1 when a check fails.
// Before migrating, run with --outside-only to record the fingerprint of everything outside
// app_private; after migrating, the full report's outsideFingerprint must be the same value.
import postgres from "postgres";
import { fingerprint, outsideSnapshot, verifySharedDatabase } from "./verify-shared";

async function main(): Promise<void> {
  const url = process.env.MIGRATION_DATABASE_URL;
  if (!url) throw new Error("MIGRATION_DATABASE_URL is not set.");
  const sql = postgres(url, { max: 1, prepare: false, onnotice: () => {} });
  try {
    if (process.argv.includes("--outside-only")) {
      const value = await sql.begin("read only", async (tx) => fingerprint(await outsideSnapshot(tx)));
      process.stdout.write(`${JSON.stringify({ outsideFingerprint: value })}\n`);
      return;
    }
    const report = await verifySharedDatabase(sql);
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    if (!report.ok) process.exitCode = 1;
  } finally {
    await sql.end();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
