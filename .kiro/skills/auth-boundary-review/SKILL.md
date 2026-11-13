---
name: auth-boundary-review
description: Review Elseglow changes that touch authentication (secp256k1 challenge-response, sessions, key backup/restore), authorization (owner, admin role), DB permissions (app_runtime grants, Data API) or what public and owner API responses expose. Use before integrating any such change or when asked to check auth, permission or privacy boundaries.
---
# Auth boundary review

## Applies to

Changes in any of:
- Registration, challenge issue/verify, login, logout, session creation/validation/revocation.
- Browser key generation, IndexedDB key storage, encrypted backup export, restore on another device.
- The authorization service, admin checks, initial admin provisioning.
- Route Handlers and Server Actions that read or change protected data.
- Migrations, roles, GRANTs, Supabase API settings, environment variables.
- Response shapes of the public feed, owner history, thank-you inbox, admin lists.

## Inputs

1. The diff or the list of changed files (from the user or the PR).
2. `.kiro/steering/architecture.md` sections "Authentication", "Database access", "Public, owner and admin boundaries".
3. The design source: `docs/Elseglow_設計正本.md`, sections "Technical Design v0.3", "Technical Design v0.4", "Technical Design v0.6" A and B.
4. Test files and test output provided by the builder, if any.

## Verification procedure

Inspect code; do not assume. For each item record pass, fail, or not verifiable, with file and line.

Challenge and signature
- [ ] Nonce is 32 random bytes from a CSPRNG; expiry 5 minutes; purpose is `register` or `login` and is server-set.
- [ ] Signed message has fixed order and unambiguous encoding including the domain tag, server origin, purpose, challenge_id, nonce, expires_at. Origin and purpose are not taken from the client.
- [ ] Exactly one signature format is accepted (design candidate: 64-byte compact, low-S) and only 33-byte compressed keys. Library is vetted; no custom curve math.
- [ ] Verification and challenge consumption are atomic; a used, expired, wrong-purpose or failed challenge cannot be reused. A replay of a successful verify does not create a second session.
- [ ] Registration requires proof of possession.
- [ ] Auth endpoints are rate limited and do not reveal whether a public key exists beyond what the flow needs.

Keys and backup
- [ ] Private key and passphrase never appear in requests, server code paths, logs, cookies or LocalStorage.
- [ ] PBKDF2-HMAC-SHA-256 with ≥16-byte salt; AES-256-GCM with a fresh 96-bit IV per encryption; metadata bound as AAD.
- [ ] Restore checks the iteration count range before deriving, recomputes the public key, matches the fingerprint and aborts on mismatch without creating an account.

Session
- [ ] Token is random with sufficient entropy; only its hash is stored; constant-time comparison.
- [ ] Cookie is `HttpOnly; Secure; SameSite=Lax`; never in URLs or JS-readable storage; expiry and logout revocation are enforced server-side on every request.
- [ ] Session lifetime is bounded (initial design value: max 7 days, TD v0.3 §4) and read from one place.
- [ ] State-changing requests pass the shared Origin/CSRF check.

Authorization
- [ ] Every protected handler calls the shared authorization service. No handler trusts `owner_id`, `role`, `status` or `decision` from input.
- [ ] Owner operations filter by the session account in the query, not after loading.
- [ ] Admin operations check the DB role per request. No API, sign-up field or settings screen can grant admin. Initial admin promotion exists only as an operator migration/DB step with an exact one-row match.

Database permissions
- [ ] No Supabase browser client, no `service_role` key, no `NEXT_PUBLIC_` secret.
- [ ] Business tables are in `app_private`, which is not an exposed Data API schema in the shared Supabase project. PUBLIC and the API roles hold no privilege on it or its objects, and nothing outside `app_private` and `app_runtime` is changed (design "共有Supabaseプロジェクトでの運用", `docs/database.md`). The project's Data API stays enabled for the other application. If the project settings cannot be seen from code, mark this "not verifiable" and request the `npm run db:verify-shared` report.
- [ ] The runtime role has no DDL, role management, superuser or BYPASSRLS; migrations use a different role.
- [ ] All SQL is parameterized.

Response exposure
- [ ] Public feed returns only opaque id, body and display fields (background, language/translation flag). No owner id, public key, timestamps, review data, counts.
- [ ] Thank-you inbox does not reveal senders. Error responses do not leak other users' data.

Tests present (check existence and the builder's recorded output)
- [ ] Reuse/expired/wrong-purpose challenge rejected; restore to same account on another device; non-admin denied on admin APIs; user A cannot read or modify user B's posts; public response field allowlist.

## Output

```
## Auth boundary review: <scope>
Verdict: PASS | PASS WITH NOTES | FAIL
Findings (most severe first):
- [BLOCKER|MAJOR|MINOR] <file:line> <what is wrong> → <expected per design section>
Not verifiable from code: <items and what evidence is needed>
Tests: <present / missing / output not provided>
Design conflicts found: <none | description with both sources>
```

Do not fix code. Do not mark an item as passed without pointing at the code that proves it.
