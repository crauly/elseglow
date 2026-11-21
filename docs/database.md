# Database

Design basis: TD v0.4 §1–2 and TD v0.6 A–B in `docs/Elseglow_設計正本.md`, as amended for the shared Supabase project ("共有Supabaseプロジェクトでの運用", GitHub issue #12).

## Shared Supabase project

Elseglow runs inside the existing Supabase project `chef-ai-workspace` (Postgres 17), which another application (Chef AI) also uses. It must not use any other project; `iwaka_project` is out of scope.

| Belongs to Chef AI, never changed by Elseglow | Belongs to Elseglow |
|---|---|
| The `public` schema, its tables, grants, RLS and policies | The `app_private` schema and everything in it |
| Default privileges of `public` and global default privileges | The `app_runtime` role and its grants |
| The project's Data API (stays enabled) and its exposed schemas | |
| The `anon`, `authenticated`, `service_role` and `authenticator` roles | |

The Data API is **not** disabled; that would break Chef AI. Instead:
- `app_private` is not one of the Data API's exposed schemas.
- PUBLIC and the API roles hold no privilege on the schema or on any object in it. Migration `0007_shared_database.sql` sealed every object that existed then, and later migrations seal what they add, because global default privileges and PostgreSQL's default EXECUTE on functions cannot be removed per schema.
- Nothing in the migrations touches `public`, other roles, default privileges outside `app_private`, extensions or system settings. `tests/integration/shared-database.test.ts` checks this statically for every migration file.

RLS was evaluated as an extra layer for `app_private` and is not used. `service_role` has BYPASSRLS, so RLS would not stop it. The API roles already have no schema USAGE and no grants, and `app_runtime` is authorized by the server services (`.kiro/steering/architecture.md`).

## Roles and connections

| Role | Used by | Connection variable | Rights |
|---|---|---|---|
| Migration (owner) role, e.g. Supabase `postgres` | `npm run db:migrate`, operator steps | `MIGRATION_DATABASE_URL` | Creates schema, tables, roles and grants |
| `app_runtime` | Next.js server at runtime | `DATABASE_URL` | `USAGE` on `app_private` and only the grants for operations the code performs |
| Supabase `anon`, `authenticated`, `service_role` | Chef AI through the Data API | none (not Elseglow's) | No access to `app_private`: schema, table, sequence and function privileges are revoked, including those from global default privileges (0007). Their rights in `public` are unchanged |

`app_runtime` is created `NOLOGIN NOINHERIT` without superuser, CREATEROLE, CREATEDB, REPLICATION or BYPASSRLS; the operator enables LOGIN later (step 5 below). It has `USAGE` on `app_private` and only the grants the code uses, most of them column-limited, added by the migration of each step (TD v0.6 A). The migrations are the source of truth; in summary:

| Table | Read | Write |
|---|---|---|
| `accounts` | yes | insert `public_key` only (never `role`) |
| `sessions` | yes | insert `account_id`, `token_hash`, `expires_at` (at most 7 days by CHECK); update `revoked_at` |
| `auth_challenges` | yes | insert (at most 5 minutes by CHECK); update `consumed_at`; delete |
| `app_settings` | yes (post point limit AC04, thank-you limit AC10, admin settings) | update `value`, `updated_at` only |
| `posts` | yes | insert the author's columns; update status, body, review lease and revision columns |
| `post_reviews` | yes | insert history rows; update `reason`, `user_message` (erased on deletion) |
| `moderation_rules` | yes | insert a version; update `status` |
| `appreciations`, `reports` | yes | insert; reports: update the resolution columns |
| `post_translations` | yes | insert, delete |
| `shiori_backgrounds` | yes (the list never selects `image`) | insert, delete; update `enabled` only |
| `schema_migrations` | no | no |

It cannot run DDL, change `accounts.role` or `public_key`, extend a session, add, remove or rename settings, rewrite rule versions, translations or stored background images, or delete accounts, sessions, posts or settings. Database triggers stop `revoked_at` and `consumed_at` from being cleared and guard the post, review, report and rule state machines (a superuser or the table owner could still disable a trigger). The integration tests in `tests/integration/db-permissions.test.ts` and the step tests check these, including Supabase API roles that held privileges before the migration ran.

The browser never connects to the database. All business tables are in the `app_private` schema.

## Migrations

SQL files in `db/migrations/` are applied in name order by `db/migrate.ts`, each recorded with a SHA-256 checksum in `app_private.schema_migrations`. All pending files run in one transaction under an advisory lock, so a failure leaves the database unchanged; statements that cannot run in a transaction are not supported. An applied file that was changed, renamed or removed stops the run. Add a new file instead of editing an applied one.

`0001_foundation.sql` was edited once before it was applied anywhere shared (issue #12): the statement `revoke create on schema public from public` acted on the whole database and was removed. A local database migrated before that change refuses to run; recreate it.

0007 sealed every object that existed when it was written. Every later migration that creates objects in `app_private` must end with the same sealing statements (revoke from PUBLIC and the API roles on the new objects); the shared-database test checks all objects after the migrations and fails otherwise.

```
MIGRATION_DATABASE_URL=... npm run db:migrate
```

## Operator steps (Human Gate)

These change an external, shared service and are done by the operator after the user approves, not by the agents. The target is fixed to the Supabase project `chef-ai-workspace`. Connection strings and passwords stay out of Git and out of conversations.

1. **Check the Data API settings, without changing them**: Dashboard → Project Settings → Data API → *Exposed schemas* must not list `app_private`. Leave the Data API and the other schemas as they are. Do not create a browser Supabase client.
2. **Record the state outside `app_private`** before migrating (read-only). `appRuntimeExists` must be `false`; if a role named `app_runtime` already exists, stop, because the migration would reuse it with its existing rights:
   ```
   MIGRATION_DATABASE_URL=... npm run db:verify-shared -- --outside-only
   ```
   Keep the printed `outsideFingerprint`. It covers the items listed in `coverage` (`OUTSIDE_COVERAGE` in `db/verify-shared.ts`): ACLs, owners, RLS, policies, triggers, default privileges, extensions, publications, role attributes, settings and memberships, and this database's ACL. It does not cover data, object definitions, or settings the database cannot show.
3. **Run migrations** with the owner connection (`MIGRATION_DATABASE_URL`, the project's `postgres` role; never the runtime URL):
   ```
   MIGRATION_DATABASE_URL=... npm run db:migrate
   ```
4. **Verify** (read-only, one READ ONLY transaction):
   ```
   MIGRATION_DATABASE_URL=... npm run db:verify-shared -- --exposed-schemas-confirmed
   ```
   Pass `--exposed-schemas-confirmed` only after step 1. Hosted Supabase keeps the exposed schemas in the API service configuration, which the database does not show; without the flag that check is `unverified` and the run exits 1. Every check must be `pass` (exit 0), and `outsideFingerprint` must equal the value from step 2. A difference means something covered changed between the two runs: stop and investigate before enabling the runtime login. If Chef AI changed its own schema in between, record a new baseline and repeat.

   The report checks:
   - `app_private` is not in the `pgrst.db_schemas` of `authenticator`;
   - PUBLIC and the API roles hold no privilege on the schema or its tables, sequences and functions;
   - no API role or `app_runtime` owns, or inherits the owner of, an `app_private` object;
   - `app_runtime` has no elevated attributes or memberships, no *effective* table or column access outside `app_private`, and no CREATE elsewhere. Effective means a table or column privilege (also through PUBLIC) together with USAGE on the object's schema.

   It also lists, without failing:
   - the default privileges that would reach new `app_private` objects (owned by the shared project);
   - privileges outside `app_private` that `app_runtime` holds but cannot reference by name, because it lacks USAGE on their schema (USAGE gates name lookup). On Supabase these are the `pg_stat_statements` views in `extensions`, which the extension grants to PUBLIC. They would become effective only if the schema's owner granted USAGE to PUBLIC or `app_runtime`; Elseglow does not change that schema;
   - functions outside `app_private` that `app_runtime` may execute because PostgreSQL gives PUBLIC EXECUTE on functions by default. This is an accepted residual: Elseglow does not change other applications' functions, and such a function still needs table privileges that `app_runtime` lacks, unless it is SECURITY DEFINER. Review that list for SECURITY DEFINER functions. `app_runtime` connects only from the server.
5. **Enable the runtime login** with a generated password that is stored only in the Vercel server environment:
   ```sql
   alter role app_runtime with login password '<generated secret>';
   ```
   Then set `DATABASE_URL` for the runtime role. With the Supabase pooler, check driver and transaction compatibility (TD v0.6 A); the client already uses `prepare: false`.
6. **First admin** (TD v0.6 B), after the operator has registered a normal account with their own key (sign-up API, or the screens once they exist). Use the public key of that account in base64url:
   ```
   MIGRATION_DATABASE_URL=... npm run db:promote-admin -- <public key base64url>
   ```
   The command matches the exact key, rolls back unless exactly one account changes, and prints only the account id. There is no API, screen or automatic promotion that grants admin.

## Demo seed (not a migration)

`content/samples/everyday-lights.json` holds the sample posts (8 at first: 4 ja, 4 en, all 6 backgrounds; more are appended over time; also shown in 日々の灯り as static samples next to published posts, see "Sample posts" below) so the random feed, the ja/en switch and the backgrounds can be checked with real rows before anyone else has posted. Migrations, the build and CI never load it. The seed submits every entry of the file, one review call each, so a longer file means more reviews and more real posts next to the static samples; check the entry count first. Running it against the shared project is a Human Gate.

```
SEED_DATABASE_URL=<app_runtime URL> SEED_SESSION_TOKEN=<session cookie value> MODERATION_PROVIDER=gemini GEMINI_API_KEY=<key> npm run db:seed-demo
```

- The review must be Gemini. With `MODERATION_PROVIDER` unset, `local-fake` or any other value, or without `GEMINI_API_KEY`, the command exits 1 before it connects to the database. The app's own provider selection is unchanged.

- The owner is the account of a live session: sign up or sign in through the app connected to the target database, then copy the value of the `__Host-elseglow_session` cookie (browser developer tools). Keep it out of files and logs; logging out revokes it.
- The command refuses any role other than `app_runtime` and an invalid session, before writing anything. Each entry goes through `createPost`: the same point and format checks, stored as `reviewing`, then the Gemini review. Only a `publish` result makes a post public. A `hold` waits for an admin; a failed or invalid review keeps the post `reviewing`, and a rerun retries it.
- Each entry has a fixed `requestKey`, so a rerun creates nothing: it reports `existing` and only resumes reviews that did not finish. A seed post the owner deleted stays deleted (reported as `conflict`, exit 1).
- The posts are ordinary posts of that owner: same feed, same translation, same deletion. There is no seed flag and no special display.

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

Every test database starts in the shared project's worst case: the API roles already have USAGE on `app_private`, and default privileges (schema-level and global) on new tables, sequences and functions. `shared-database.test.ts` also models the other application's `public` schema (tables with grants to the API roles, RLS, a policy, a function, `authenticator` exposing `public`). It checks that the migrations leave all of it unchanged and that the verification passes.

## Sample posts in 日々の灯り (no database)

User decisions (2026-11-18, changed 2026-11-20): the feed shows the texts of `content/samples/everyday-lights.json` as samples, always together with published posts in the same random order (`mixedFeed` in `src/shared/posts/samples.ts`, `FeedViewer`), not only while no post is published. They are static display data: never stored, no account, no review, no thank-you or report, and labelled as samples. Each has its text in the other language, shown with the usual translation label. The ordinary review, authentication and publication rules for posts are unchanged.

To add samples, append objects to the array in that file (the only source); do not edit or reorder the existing ones. Each needs `requestKey` (a new UUID), `language` (`ja` or `en`), `backgroundId` (one of the 6), `body` and `translation` (the text in the other language). `src/shared/posts/samples.ts` validates the file when it loads, and `samples.test.ts` (`npm test`) checks unique keys, backgrounds, languages and the format rules. A malformed entry makes the module fail to load, which fails the build and the pages that show the feed, so run `npm test` after appending.
