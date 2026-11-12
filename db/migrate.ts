import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import type { Sql } from "postgres";

// Resolved from the repository root; npm scripts and tests run there.
export const MIGRATIONS_DIR = path.resolve("db", "migrations");

// Arbitrary constant key so two migration runs never interleave.
const MIGRATION_LOCK_KEY = 7_412_903_118;

type MigrationFile = { version: string; sql: string; checksum: string };

async function loadMigrations(dir: string): Promise<MigrationFile[]> {
  const names = (await readdir(dir)).filter((name) => name.endsWith(".sql")).sort();
  return Promise.all(
    names.map(async (name) => {
      const sql = await readFile(path.join(dir, name), "utf8");
      return {
        version: name.replace(/\.sql$/, ""),
        sql,
        checksum: createHash("sha256").update(sql).digest("hex"),
      };
    }),
  );
}

/**
 * Applies pending migrations in order, each in its own transaction.
 * Must be called with the migration (owner) role connection, never app_runtime.
 * Fails if an applied migration file was changed afterwards.
 */
export async function migrate(sql: Sql, dir: string = MIGRATIONS_DIR): Promise<string[]> {
  const migrations = await loadMigrations(dir);
  const applied: string[] = [];

  await sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(${MIGRATION_LOCK_KEY})`;
    await tx`create schema if not exists app_private`;
    await tx`
      create table if not exists app_private.schema_migrations (
        version text primary key,
        checksum text not null,
        applied_at timestamptz not null default now()
      )
    `;

    const rows = await tx<{ version: string; checksum: string }[]>`
      select version, checksum from app_private.schema_migrations
    `;
    const done = new Map(rows.map((row) => [row.version, row.checksum]));

    for (const migration of migrations) {
      const recorded = done.get(migration.version);
      if (recorded !== undefined) {
        if (recorded !== migration.checksum) {
          throw new Error(`Migration ${migration.version} was modified after it was applied.`);
        }
        continue;
      }
      await tx.savepoint(async (step) => {
        await step.unsafe(migration.sql);
        await step`
          insert into app_private.schema_migrations (version, checksum)
          values (${migration.version}, ${migration.checksum})
        `;
      });
      applied.push(migration.version);
    }
  });

  return applied;
}
