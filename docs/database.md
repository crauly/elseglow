# Database

Design basis: TD v0.4 §1–2 and TD v0.6 A–B in `docs/Elseglow_設計正本.md`.

## Roles and connections

| Role | Used by | Connection variable | Rights |
|---|---|---|---|
| Migration (owner) role, e.g. Supabase `postgres` | `npm run db:migrate`, operator steps | `MIGRATION_DATABASE_URL` | Creates schema, tables, roles and grants |
| `app_runtime` | Next.js server at runtime | `DATABASE_URL` | `USAGE` on `app_private` and only the grants for operations the code performs |
| Supabase `anon`, `authenticated`, `service_role` | Supabase Data API | none | No access to `app_private`: schema, table, sequence and function privileges, and the migration role's default privileges for future objects, are revoked by the migration |

`app_runtime` is created `NOLOGIN NOINHERIT` without superuser, CREATEROLE, CREATEDB, REPLICATION or BYPASSRLS. After step A it can only `SELECT` from `accounts` and `sessions`. It cannot run DDL, insert accounts, set or change `accounts.role`, create or alter sessions, delete accounts, or read `app_settings` and `schema_migrations`. Each later step adds the grants for the operations it introduces (TD v0.6 A); account creation in step B must grant `INSERT (public_key)` only, never the `role` column. The integration tests in `tests/integration/db-permissions.test.ts` check each of these, including Supabase API roles that held privileges before the migration ran.

The browser never connects to the database. All business tables are in the `app_private` schema.

## Migrations

SQL files in `db/migrations/` are applied in name order by `db/migrate.ts`, each recorded with a SHA-256 checksum in `app_private.schema_migrations`. All pending files run in one transaction under an advisory lock, so a failure leaves the database unchanged; statements that cannot run in a transaction are not supported. An applied file that was changed, renamed or removed stops the run. Add a new file instead of editing an applied one.

```
MIGRATION_DATABASE_URL=... npm run db:migrate
```

## Operator steps (Human Gate)

These change an external service and are done by the operator, not by the agents:

1. **Supabase project**: disable the Data API in the project settings (TD v0.6 A). Do not create a browser Supabase client.
2. **Run migrations** against the project with the owner connection, then confirm every value is `f` (PostgreSQL only warns when a revoke had no effect, so check the result):
   ```sql
   select r, has_schema_privilege(r, 'app_private', 'USAGE'),
          has_table_privilege(r, 'app_private.accounts', 'SELECT,INSERT,UPDATE,DELETE'),
          has_table_privilege(r, 'app_private.sessions', 'SELECT,INSERT,UPDATE,DELETE')
   from unnest(array['anon', 'authenticated', 'service_role']) r;
   ```
   Default privileges held by other roles (for example `supabase_admin`) or set globally are not removed by the migration. Confirm none mention the API roles for `app_private` or for the global scope (`defaclnamespace` = 0):
   ```sql
   select defaclrole::regrole, defaclnamespace::regnamespace, defaclobjtype, defaclacl
   from pg_default_acl
   where defaclnamespace in (0, 'app_private'::regnamespace);
   ```
3. **Enable the runtime login** with a generated password that is stored only in the Vercel server environment:
   ```sql
   alter role app_runtime with login password '<generated secret>';
   ```
   Then set `DATABASE_URL` for the runtime role. With the Supabase pooler, check driver and transaction compatibility (TD v0.6 A); the client already uses `prepare: false`.
4. **First admin** (TD v0.6 B), after the operator has registered a normal account with their own key (step B):
   ```sql
   update app_private.accounts set role = 'admin' where public_key = decode('<33-byte key hex>', 'hex');
   -- Abort unless exactly one row was updated.
   ```
   There is no API, screen or automatic promotion that grants admin.

## Local integration tests

A disposable PostgreSQL 17 container on `127.0.0.1:54329`:

```
npm run test:db:up
TEST_DATABASE_URL=postgres://postgres:postgres@127.0.0.1:54329/postgres npm run test:integration
npm run test:db:down
```

Each test file creates and drops its own database. Never point `TEST_DATABASE_URL` at a shared or production server.
