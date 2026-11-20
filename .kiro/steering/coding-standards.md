---
inclusion: always
---
# Elseglow: coding standards

These are engineering conventions. Product behavior comes from `project.md` and `architecture.md`. Library choices not listed here are not decided; when you introduce one, state why and record it in the PR.

## Toolchain in use (step A)

- Next.js 16.4 (App Router, `cacheComponents`), React 19, Tailwind CSS 4, TypeScript 5, Node.js ≥ 22.12.
- This Next.js version differs from older releases. Before using a Next.js API, read the matching guide in `node_modules/next/dist/docs/` and follow its deprecation notices. `agentRules: false` keeps `next dev` from rewriting `AGENTS.md`.
- `postgres` (postgres.js 4) for SQL: tagged-template parameters, `sql.begin` transactions, works with the Supabase pooler using `prepare: false`.
- `zod` 4 for runtime validation at trust boundaries.
- `vitest` with two projects: `unit` (`src/**/*.test.ts`) and `integration` (`tests/integration/`, real PostgreSQL 17 in Docker). See `docs/database.md`.
- Layout: `src/app` (routes, UI), `src/server/{config,db,domain,auth,repositories,services,http}`, `src/shared` (pure code usable on both sides), `db/` (migrations and runner).
- Route Handlers start with `requestActor(request)` and Server Actions with `actionActor()` from `src/server/http/request-context.ts`. Nothing else reads the session cookie.

## TypeScript

- `strict: true`. No `any`, no non-null assertions (`!`) to silence errors, no `@ts-ignore`. Use `unknown` and narrow.
- Validate every value that crosses a trust boundary (request body, query, cookies, headers, AI output, backup file, DB JSON columns) with a runtime schema before use. Types alone do not validate.
- Model states and codes as string literal unions derived from one constant, for example `POST_STATUSES = [...] as const`. The DB CHECK constraint, the TypeScript type and the transition table use the same list.
- Prefer discriminated unions for results (`{ ok: true, value } | { ok: false, error }`) in domain services.
- Branded types for identifiers that must not be mixed (`AccountId`, `PostId`).
- No circular imports. Dependency direction: `app/` → `server/services` → `server/repositories` → `server/db`. Shared pure code (validation schemas, point counting, emoji detection) may be imported by both client and server but has no side effects.

## Next.js App Router

- Server Components by default. Add `"use client"` only for interaction (input, key handling, signing).
- Everything under the server layers imports `server-only`. Secrets, the DB client and AI clients are never importable from client code.
- Environment variables without `NEXT_PUBLIC_` hold secrets. Never put a secret in a `NEXT_PUBLIC_` variable.
- Route Handlers and Server Actions are thin: check Origin/CSRF and get the actor (`requestActor` / `actionActor`) → for an admin route that reads a body or parameters, confirm the admin role before reading them → parse → call one domain service → map result. Where ownership depends on the parsed input (a user route), the service checks it after parsing. No business rules or SQL in them.
- State-changing requests check `Origin` and CSRF through one shared helper.
- Caching: public feed responses and anything user-specific are dynamic. Do not let a cache serve one user's data to another, or serve deleted or unpublished posts.
- Respect Vercel function time limits: the AI call has a timeout shorter than the review lease.

## Single source of truth

- One authoritative place per fact: `posts.status` for publication; `app_settings` for limits; `moderation_rules` (versioned) for criteria; `asset-manifest.json` for background ids; one message catalog per language for UI text.
- Do not duplicate business constants in the UI. The UI reads the same setting the server enforces.
- Do not cache derived state (counts, flags) in a second column unless the design requires it.

## Database access

- Parameterized queries only. Never build SQL by string concatenation with input.
- All access goes through the repository layer with the `app_runtime` role. No Supabase browser client, no `service_role` in the app.
- Schema changes only through versioned migrations in the repository, applied with the migration role. Constraints (PK, FK, UNIQUE, CHECK, NOT NULL) mirror the design's invariants.
- Use transactions for multi-row invariants (state change + history row, thank-you limit check + insert, delete + erase copies).
- Concurrency: conditional updates (`UPDATE ... WHERE id = $1 AND status = 'reviewing' AND review_attempt_id = $2`) and check the affected row count. Use `SELECT ... FOR UPDATE` where a read-then-write must be atomic.
- Never hold a transaction open across a network call to an external service.
- Select only the columns the caller needs. Public queries never select owner or timestamp columns into the response object.

## N+1 and query efficiency

- Never query inside a loop over records. Load related data with a join or a single `WHERE id = ANY($1)` batch.
- Every list query has an explicit bound (`LIMIT`), including admin lists and owner history.
- Random feed selection must not scan and sort the whole table per request once data grows; choose a bounded method and note its trade-off in the PR.
- Add an index for every foreign key and every column used in a hot `WHERE` or `ORDER BY`.
- When reviewing, count queries per request for list endpoints.

## Errors and failure handling

- Domain services return typed errors (for example `NotFound`, `Forbidden`, `Conflict`, `ValidationFailed`, `ReviewUnavailable`). Handlers map them to HTTP status and a user-safe message.
- Never expose stack traces, SQL, internal ids of other users or public keys in responses.
- Never log secrets, session tokens, private keys, passphrases, backup contents or full post bodies of other users. Log ids and error codes.
- External AI failure, timeout or invalid output keeps the post `reviewing`. It is never reported to the user as a policy violation.
- Translation failure falls back to the original with its language label.
- Messages shown to users are polite, calm and specific about the content, never blaming the person (AC13). Input text is never discarded on error.
- Do not swallow errors. Either handle with a defined outcome or let it propagate to the handler boundary.

## Security

- Authorization is checked on the server for every protected operation, using the account from the verified session. Never accept `owner_id`, `role`, `status` or `decision` from the client.
- Crypto: vetted libraries only (`@noble/curves` candidate, Web Crypto). No custom primitives.
- Comparisons of secrets and token hashes use constant-time comparison.
- Cookies: `HttpOnly; Secure; SameSite=Lax`.

## UI

- Mobile first, then desktop. Readable text over every background (contrast check), keyboard and screen reader usable.
- All UI strings in ja and en catalogs. No hard-coded user-facing strings in components.
- Use the provided image files as-is from the repository copy of the handoff package.

## Quality bar

- Code compiles with no type errors and passes lint before review.
- Each behavior from the design that a change touches has a test at the cheapest level that proves it (unit for pure rules, integration against PostgreSQL for transactions, constraints and concurrency, using a local or dedicated test database and never production data, E2E only for flows that need a browser).
- Security-relevant invariants (auth, state transitions, public response shape) always have an automated test.
- No dead code, no commented-out code, no TODO without an explanation.
