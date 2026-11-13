---
inclusion: always
---
# Elseglow: architecture and trust boundaries

Derived from ADR-001, ADR-002, Architecture v0.3 and Technical Design v0.1–v0.6 in `docs/Elseglow_設計正本.md`. Table and column names below are the design's names. Details marked "design" may be refined during implementation without changing behavior; anything that changes behavior or a boundary needs the user.

## Stack (ADR-001, adopted)

- Next.js App Router, React, TypeScript, Tailwind CSS. One full-stack codebase.
- Vercel Hobby for app and functions. PostgreSQL in the existing Supabase project `chef-ai-workspace`, shared with another application (decision "共有Supabaseプロジェクトでの運用", issue #12). No other or new paid project.
- Server logic in Route Handlers and Server Actions, used only where needed.
- No separate Python/Go backend. Identity comes from our own signature-verified sessions, so Supabase Auth is not the identity source (derived from ADR-002 and TD v0.4/v0.6).

## Responsibility layers

```
Browser (UI, key generation, signing, local key encryption)
  → Route Handler / Server Action      (parse request, call one service, map result to response)
  → Authorization service              (session → account, role, ownership; Origin/CSRF check)
  → Domain services                    (business rules, allowed state transitions, limits)
  → Repository / data access           (parameterized SQL, transactions, conditional updates)
  → PostgreSQL, schema app_private     (constraints: PK/FK, UNIQUE, CHECK)
External: AI moderation, AI translation  (called only from domain services on the server)
```

- Route Handlers and Server Actions share the same authorization and domain services. No screen, admin page, SQL function or helper may bypass them.
- Validation of input shape happens at the boundary; business rules live only in domain services; persistence only in data access; presentation only in UI.
- Settings (30-point limit, thank-you limit 1, active rule version) come from `app_settings` / `moderation_rules`. The UI displays the same setting version; the server makes the final decision.

## Database access (TD v0.4, v0.6)

- The browser never talks to Supabase or the database. Elseglow uses no Supabase client and no Data API.
- The Supabase project is shared. Its Data API stays enabled for the other application, so it is not disabled. Instead `app_private` is not an exposed schema, and PUBLIC and `anon`/`authenticated`/`service_role` hold no privilege on the schema or any object in it (migration 0007 seals them against global default privileges).
- Elseglow changes nothing outside `app_private` and its own `app_runtime` role: no statement on `public`, other roles, default privileges outside `app_private`, extensions or system settings. Migration 0007 sealed all objects that existed then, and every later migration seals the objects it adds. `tests/integration/shared-database.test.ts` enforces both rules, and `npm run db:verify-shared` checks the real project read-only (`docs/database.md`).
- Business tables live in the non-public schema `app_private`.
- The app connects with a dedicated LOGIN role (design example: `app_runtime`) with only USAGE and the needed SELECT/INSERT/UPDATE/DELETE and sequence grants. No DDL, no role grants, no superuser, no BYPASSRLS.
- Migrations run with a separate, higher-privilege role, never from request handling.
- RLS based on `auth.uid()` is not used. Authorization is enforced in the server services; the DB enforces integrity with constraints, conditional updates and transactions.
- Connection credentials exist only in Vercel server environment variables. No `service_role` key in the app.
- Connection via the Supabase pooler is a candidate; verify driver, prepared statement and transaction compatibility.

## Data model (TD v0.1–v0.2, design)

- `accounts`: `id`, `public_key` (unique), `role` (user/admin), `created_at`. No name, email, phone or profile.
- `auth_challenges`: id, public key fingerprint, `nonce_hash`, `purpose`, `expires_at`, `consumed_at`.
- sessions: random token, only its hash stored, revocable.
- `posts`: `id`, `owner_id`, `body`, `status`, `review_revision`, `policy_version`, `request_key`, `review_attempt_id`, `review_lease_until`, `background_id`, original language, `created_at`, `updated_at`. `UNIQUE(owner_id, request_key)`.
- `post_reviews`: append-only history: `post_id`, `revision`, `source` (ai/admin), `decision`, `rule_ids`, `explanation`, `policy_version`, `created_at`, admin decider id for admin decisions.
- `appreciations`: `post_id`, `sender_id`, `reaction_code`, `created_at`.
- `reports`: `post_id`, `reporter_id`, `reason_code`, `status` (pending/resolved), `resolution`.
- `app_settings`, `moderation_rules` (`version` unique, `status` draft/active/retired, `policy`, `examples`).
- Translation storage: key on original version + target language (+ engine version). Location not yet decided.

Single source of truth: `posts.status` is the only publication authority. `post_reviews` is history. Do not add `is_published`, `approved` or any second publication flag.

## Post state machine (6 states)

States: `reviewing`, `published`, `rejected`, `held`, `unpublished`, `deleted`.

| From | To | Who / condition |
|---|---|---|
| (new) | `reviewing` | Logged-in owner. Client never supplies `status`. |
| `reviewing` | `published` / `rejected` / `held` | Server, after validating the AI result for the same `review_revision` and `review_attempt_id` |
| `reviewing` | `reviewing` | AI error, timeout or abort: stays non-public, retry allowed |
| `rejected` | `reviewing` | Owner submits a revised unpublished draft (new revision) |
| `rejected` | `held` | Owner appeals; prior AI reason kept in history (TD v0.4) |
| `held` | `published` / `rejected` | Admin only |
| `published` | `unpublished` | Admin only |
| `published`/`rejected`/`held`/`unpublished` | `deleted` | Owner |

- A deleted, unpublished or admin-decided post is never changed by a late AI response.
- An admin unpublish is never reversed by an AI re-review.
- Published bodies are never edited, by owner or admin.

## Moderation flow (Architecture v0.3, TD v0.2)

1. Owner submits `body` + `request_key` (+ `background_id`). The server checks session, points, emoji/kaomoji, links and other deterministic rules. A clear format violation returns a gentle explanation before any AI call; the text is kept.
2. Insert `reviewing` with the idempotency key. A same-key retry returns the existing post; same key with a different body is a conflict error.
3. Acquire the review lease with one conditional update (`status='reviewing'` and no live lease) and set `review_attempt_id` and `review_lease_until`. Commit. Do not hold a transaction open across the AI call.
4. Call AI with body, active policy version, policy and examples only. No account id, public key or history.
5. Validate the AI output strictly: `decision` ∈ {publish, reject, hold}, `rule_ids` exist in that policy version, reject has a rule-linked reason. Invalid, empty or failed output: the post stays `reviewing` (never published, never treated as a violation).
6. In one transaction, apply the result only if `post_id`, `status='reviewing'`, `review_revision` and `review_attempt_id` all still match, and insert the `post_reviews` row.
7. No cron, queue or worker is required by the MVP. Retry is an explicit owner or admin action.

## Authentication (ADR-002, TD v0.3)

- secp256k1 ECDSA over SHA-256 using a vetted library (candidate `@noble/curves`). No custom crypto, no Bitcoin network, wallet or blockchain.
- Keys: 32-byte private scalar from a secure RNG, 33-byte compressed public key. Exactly one signature format is accepted; the candidate is the 64-byte compact form normalized to low-S. Binary↔text: base64url without padding.
- Challenge: 32-byte random nonce, 5-minute expiry, purpose `register` or `login`. The signed message is a fixed-order, unambiguous UTF-8 encoding of `kiroween-auth-v1`, server-defined origin, purpose, challenge_id, nonce, expires_at.
- Signature verification and challenge consumption are atomic. A consumed or failed challenge can never be reused. Registration also requires proof of key possession.
- The private key and the recovery passphrase never leave the browser.
- Local storage: private key encrypted in IndexedDB (PBKDF2-HMAC-SHA-256, salt ≥16 bytes, AES-256-GCM, fresh 96-bit IV). Never plaintext in LocalStorage, cookies, logs or the server.
- Backup file v1: `format`, `version`, `curve`, `kdf`, iterations, `salt`, `cipher`, `iv`, `ciphertext`, public key fingerprint. Metadata is bound as AES-GCM AAD. On restore, enforce the iteration range before deriving.
- Restore on another device: decrypt locally, recompute the public key, match the fingerprint, then sign in to the same account. On failure, abort; never create a new account implicitly.
- Session: random token, hash stored in DB, cookie `HttpOnly; Secure; SameSite=Lax`, max 7 days (initial design value), revoked on logout. Rate limiting on auth APIs.
- Admin: role checked in the DB on every admin request. A cookie alone never grants admin. The first admin is a normal registered account promoted once through the operator-held migration/DB path after exact public-key match (abort if not exactly 1 row). No public promotion API, no auto-promotion.

## Public, owner and admin boundaries

- Public feed (no auth): `status='published'` filtered in SQL; response is an opaque post id and body (TD v0.1). Derived from later decisions: `background_id` and the original/translated language indication needed for display. Never author id, public key, timestamps, review data or counts.
- Owner (auth): own posts only, with body, time, status, received thank-yous (batched, sender not exposed), delete, retry, revise (rejected only), appeal.
- Logged-in user: post, send thank-you (limit checked in a transaction with row locking), report with a reason (stored only, no status change).
- Admin (auth + DB role): review held items, appeals and reports; publish, reject, unpublish; change settings and rule versions. The decision and the history row are written in one transaction, including the decider id. A stale state is re-fetched, never overwritten.
- Errors for denied access do not reveal other users' posts, keys or internal data. Hiding UI is never a substitute for a server check.

## Deletion (TD v0.6 C)

Owner delete, in one transaction: remove from feed and history views, erase the body and unpublished drafts and any copied text in reviews or translations. A minimal `deleted` tombstone without body may remain for referential integrity.

## Translation (START HERE v2.0)

Required (START HERE v2.0): reuse translations by original version + target language, fall back to the original on failure, keep the original as the only authority. Recommended in the design log, not yet decided: translate published originals on demand, only for the language a reader requests (ja⇄en). Engine, cost limit and cache location are pre-implementation decisions. Invalidate when the original changes. On failure fall back to the original and show its language. Translations never carry their own status. No non-public post or identifying data goes through the translation path.
