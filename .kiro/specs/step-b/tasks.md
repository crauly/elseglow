# Step B: authentication, key backup and restore, admin provisioning

Source: `docs/Elseglow_設計正本.md`, "工程5 Implementation Plan v1.0" §2 B ("本人認証：ブラウザ内secp256k1鍵生成、登録challenge署名、再ログイン、期限付きセッション、AES-GCM暗号化バックアップ／復元、管理者アカウントの初期権限設定を正規DB管理経路で実施。署名・バックアップのテストを先に通す"), "Technical Design v0.3" §1–5, "Technical Design v0.4" §2, "Technical Design v0.6" B and D, "ADR-002 正式採用".

Follow-ups carried in from step A (docs/kiro-harness-evidence.md, docs/database.md): grant `INSERT (public_key)` on accounts only, never `role`; session create/revoke grants limited to the columns used; DB-level 7-day session cap; make un-revoking a session impossible; an end-to-end test that runs a Server Action or Route Handler through `requestActor`/`actionActor`.

## Tasks

- [x] T1 Migration `0002_auth.sql` (TD v0.3 §2, §4; TD v0.4 §1). `auth_challenges` (`id`, `public_key_fingerprint`, `nonce_hash`, `purpose` in register/login, `expires_at`, `consumed_at`); column-limited grants for `app_runtime`; session cap `expires_at <= created_at + 7 days`; trigger that forbids clearing `revoked_at`. Test: `tests/integration/db-permissions.test.ts` (grants, cap, un-revoke, API roles on the new table).
- [x] T2 Shared auth primitives `src/shared/auth/` (TD v0.3 §1–2): base64url without padding, 33-byte compressed key validation, key fingerprint, the signed message (`kiroween-auth-v1`, origin, purpose, challenge_id, nonce, expires_at as length-prefixed UTF-8), sign and verify (`@noble/curves` secp256k1, 64-byte compact, low-S). Test: unit tests with fixed vectors, malleated (high-S), wrong length, wrong purpose or origin.
- [x] T3 Encrypted key backup `src/client/keys/` (TD v0.3 §3, TD v0.6 D): key generation, backup format v1 (PBKDF2-HMAC-SHA-256, salt ≥ 16 bytes, AES-256-GCM, fresh 96-bit IV, metadata as AAD, public key fingerprint), restore with iteration bounds checked before deriving, public key recomputed and fingerprint matched; IndexedDB store holding only the encrypted record. Test: unit tests round trip, wrong passphrase, tampered metadata or ciphertext, out-of-range iterations, fingerprint mismatch, nothing plaintext in the store.
- [x] T4 Auth service (TD v0.3 §2, §4): `issueChallenge` (32-byte nonce, 5 minutes, only the nonce hash stored, bounded outstanding challenges per key, expired rows pruned) and `verifyChallenge` (one transaction: conditional consume by id, purpose and key; nonce hash check; signature check; register creates the account, login finds it; creates the session with only its hash stored). A challenge is spent by any attempt. Test: integration tests for reuse, expiry, wrong purpose, wrong key, bad signature, register of an existing key, login of an unknown key, concurrent verify of one challenge, token never stored.
- [x] T5 Route Handlers `/api/auth/challenge`, `/api/auth/verify`, `/api/auth/logout` (TD v0.3 §4; TD v0.5 §2): zod-validated bodies, shared `requestActor` Origin check, `__Host-` cookie `HttpOnly; Secure; SameSite=Lax`, `no-store`, error codes only. Test: integration test through the handlers: register → cookie → authenticated actor → logout → actor anonymous; foreign Origin rejected.
- [x] T6 Client auth flow `src/client/auth/` (TD v0.3 §2–3, TD v0.5 §2): register, login and restore-then-login against the endpoints with the shared signing code; failures never create a second account. Test: integration test that registers on "device 1", restores the backup on "device 2" and logs in to the same account id.
- [x] T7 Operator admin promotion `db/promote-admin.ts` and `npm run db:promote-admin` (TD v0.6 B): exact public key match, aborts and rolls back unless exactly one row changes, prints only the account id. Test: integration test, including zero and unknown key and that `app_runtime` still cannot do it.
- [x] T8 Docs and evidence: `docs/database.md` operator steps for B, `docs/kiro-harness-evidence.md`.

## Acceptance (Implementation Plan v1.0 §2 B)

- A used, expired, wrong-purpose, wrong-key or failed challenge cannot be reused (T4).
- Restoring the backup on another device gives the same account id, so the same owner history (T6).
- No public API, field or screen promotes an account to admin; a regular user cannot reach admin (T1, T7, authorization tests from step A).
- Signature and backup tests pass (T2, T3).

## Out of scope for this step

Screens for sign-up, backup and restore, and their ja/en text (step F with the UI catalogs); owner-history queries (step C).

## Open questions (not decided here)

- Rate limiting against mass registration: TD v0.3 §2 asks for rate limits on auth APIs, but the design collects no IP address and does not say how to limit registrations. This step bounds outstanding challenges per public key only. Per-client or global limits need a user decision.
- PBKDF2 iteration count: v1 uses 600,000 as default and accepts 600,000 to 2,000,000 on restore. On-device timing (TD v0.6 D) is not measured here.
- The signing domain tag stays `kiroween-auth-v1` as written in TD v0.3.

## Follow-ups

From the Kiro review of step B (MINOR, not fixed in this step):

- A successful sign-in does not revoke a session cookie the browser already holds; the old session lives until expiry or logout. Not required by the design; decide whether sign-in should replace it.
- The "at most 5 open challenges per key" bound is soft: concurrent issues for one key can exceed it by a few. It is not a rate limit guarantee; see the open question on per-client limits.
- `actionActor` is not yet exercised end to end; add the test with the first Server Action (step C).
- Operator evidence still needed on the real Supabase project: `app_private` not exposed and sealed (`npm run db:verify-shared`, issue #12; the shared project's Data API stays enabled), pooler compatibility (docs/database.md).
