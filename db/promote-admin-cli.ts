// Usage: MIGRATION_DATABASE_URL=... npm run db:promote-admin -- <public key, base64url>
// Prints only the id of the promoted account.
import postgres from "postgres";
import { promoteAdmin } from "./promote-admin";

async function main(): Promise<void> {
  const url = process.env.MIGRATION_DATABASE_URL;
  const key = process.argv[2];
  if (!url || !key) {
    throw new Error("Usage: MIGRATION_DATABASE_URL=... npm run db:promote-admin -- <public key base64url>");
  }
  const sql = postgres(url, { max: 1, prepare: false, onnotice: () => {} });
  try {
    console.log(`Promoted account ${await promoteAdmin(sql, key)} to admin.`);
  } finally {
    await sql.end();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
