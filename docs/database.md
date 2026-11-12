# Database

Design basis: TD v0.4 §1–2 and TD v0.6 A–B in `docs/Elseglow_設計正本.md`.

## Roles and connections

| Role | Used by | Connection variable | Rights |
|---|---|---|---|
| Migration (owner) role, e.g. Supabase `postgres` | `npm run db:migrate`, operator steps | `MIGRATION_DATABASE_URL` | Creates schema, tables, roles and grants |
| `app_runtime` | Next.js server at runtime | `DATABASE_URL` | `USAGE` on `app_private` and only the grants for operations the code performs |
| Supabase `anon`, `authenticated`, `service_role` | Supabase Data API | none | No access to `app_private`: schema, table, sequence and function privileges, and the migration role's default privileges for future objects, are revoked by the migration |

`app_runtime` is created `NOLOGIN NOINHERIT` without superuser, CREATEROLE, CREATEDB, REPLICATION or BYPASSRLS. Its grants are column-limited and added step by step (TD v0.6 A). After step B it can: read `accounts`, `sessions` and `auth_challenges`; create an account with a `public_key` only (never a `role`); create a session (`account_id`, `token_hash`, `expires_at`, at most 7 days by CHECK) and set its `revoked_at`; create a challenge (at most 5 minutes by CHECK), mark it consumed and delete expired ones. Database triggers stop `revoked_at` and `consumed_at` from being cleared by `app_runtime` and the API roles (a superuser or the table owner could still disable the trigger). It cannot run DDL, set or change `accounts.role` or `public_key`, extend a session, delete accounts or sessions, or read `app_settings` and `schema_migrations`. The integration tests in `tests/integration/db-permissions.test.ts` check each of these, including Supabase API roles that held privileges before the migration ran.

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
4. **First admin** (TD v0.6 B), after the operator has registered a normal account with their own key (sign-up API, or the screens once they exist). Use the public key of that account in base64url:
   ```
   MIGRATION_DATABASE_URL=... npm run db:promote-admin -- <public key base64url>
   ```
   The command matches the exact key, rolls back unless exactly one account changes, and prints only the account id. There is no API, screen or automatic promotion that grants admin.

## Authentication endpoints (step B)

The session cookie is `__Host-elseglow_session` (`HttpOnly; Secure; SameSite=Lax; Path=/`, 7 days). `APP_ORIGIN` must be the exact https origin of the deployment (plain http only for localhost): it is the origin that signed challenges are bound to. Sign-up spam is bounded per public key only (5 open challenges); per-client limits are an open decision (`.kiro/specs/step-b/tasks.md`).

## Local integration tests

A disposable PostgreSQL 17 container on `127.0.0.1:54329`:

```
npm run test:db:up
TEST_DATABASE_URL=postgres://postgres:postgres@127.0.0.1:54329/postgres npm run test:integration
npm run test:db:down
```

Each test file creates and drops its own database. Never point `TEST_DATABASE_URL` at a shared or production server.
