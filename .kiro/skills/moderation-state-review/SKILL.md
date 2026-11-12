---
name: moderation-state-review
description: Review Elseglow changes to post states and moderation - the 6-state machine (reviewing, published, rejected, held, unpublished, deleted), deterministic format checks, AI review contract, review leases and attempt ids, retries, revisions, appeals, admin decisions, reports, deletion and translation invalidation. Use before integrating any such change or when asked to check moderation, Human Gate or race conditions.
---
# Moderation and state review

## Applies to

Changes in any of:
- Post creation, `request_key` idempotency, format checks (points, emoji/kaomoji, links).
- AI review call, output schema validation, lease acquisition, result application, retry.
- Revision of rejected drafts, appeals, admin decisions on held/appealed/reported posts, unpublish.
- Reports, owner deletion, erasure of copies, translation cache invalidation.
- `moderation_rules` versions and `app_settings` limits.

## Inputs

1. The diff or changed files.
2. `.kiro/steering/architecture.md` sections "Post state machine", "Moderation flow", "Deletion", "Translation".
3. The design source `docs/Elseglow_設計正本.md`, sections "Architecture v0.3", "Technical Design v0.1" §2, "Technical Design v0.2", "Technical Design v0.4" §2–3, "Technical Design v0.5" §2–3, "Technical Design v0.6" C, and the ja/en sections of START HERE v2.0.
4. Tests and the builder's test output, if any.

## Verification procedure

Record pass, fail, or not verifiable, with file and line.

Single source of truth
- [ ] `posts.status` is the only publication authority. No `is_published`, `approved` or equivalent second flag; no feed query that uses anything else.
- [ ] Status values in DB CHECK, TypeScript type and transition table come from one list.
- [ ] The client can never set `status`, `decision`, `rule_ids` or `review_revision`.

Transitions (compare with the table in architecture.md)
- [ ] Each implemented transition matches the actor and precondition. Any transition not in the table is rejected.
- [ ] `held → published/rejected` and `published → unpublished` only through the admin service with a DB role check.
- [ ] A report creates a record only and never changes post status.
- [ ] Owner deletion is allowed from the listed states and is final; deleted posts cannot be republished.
- [ ] Published bodies are never updated. Revision is only for `rejected` drafts and creates a new revision.
- [ ] Appeal moves `rejected → held`, keeps the AI reason in `post_reviews`, and repeated appeals do not create duplicate pending items.
- [ ] Concurrent appeal and revision: check what the code does and flag it as an open design item (TD v0.5 candidate A is undecided). Do not accept a silent choice.

Idempotency
- [ ] `UNIQUE(owner_id, request_key)` exists. Same key retry returns the original post; same key with a different body returns a conflict; a different key with the same body is allowed.

AI review and races
- [ ] Deterministic checks run on the server before any AI call; violations return a gentle explanation and keep the text.
- [ ] Only body, policy version, policy and examples go to the AI. No account id, public key or history.
- [ ] Lease acquisition is one conditional update on `status='reviewing'` with no live lease. No transaction is open during the AI call. AI timeout < lease duration.
- [ ] Output is schema-validated: `decision` in {publish, reject, hold}; every `rule_id` exists in the pinned policy version; reject has a rule-linked reason. Invalid output keeps `reviewing`.
- [ ] Result application checks `post_id`, `status='reviewing'`, `review_revision`, `review_attempt_id` and the affected row count, and inserts `post_reviews` in the same transaction.
- [ ] AI failure is shown as "could not finish, retry", never as a violation. No automatic unbounded retries, no cron or queue added.
- [ ] Admin decisions and AI decisions are distinguished by `source` and the admin decider id is stored; no AI retry after an admin decision.

Settings and limits
- [ ] Point limit, thank-you limit and active rule version are read from `app_settings` / `moderation_rules`, changeable only by admins, and enforced on the server.
- [ ] The thank-you limit check and insert run in one transaction with row locking, so concurrent sends cannot exceed the limit. Raising the limit allows further sends; history is kept.
- [ ] Activating a new rule version adds a version; it never overwrites the active one.

Deletion and translation
- [ ] Deletion transaction removes the post from feed and history and erases body, drafts and copied text (reviews, translations). A tombstone keeps no body.
- [ ] Translations are keyed on original version and target language, are invalidated when the original changes, are never served after deletion or unpublish, and have no status of their own.
- [ ] Translation failure falls back to the original with its language label.

User-facing messages
- [ ] Rejection explains the criterion and marks certain vs. presumed; hold says it awaits review without inventing a reason; tone follows AC13.

Tests present (check existence and recorded output)
- [ ] Double submit = 1 post; same key different body rejected; two concurrent reviews → only the lease holder applies; late AI result after delete, unpublish, admin decision or revision is ignored; invalid schema / unknown rule id / AI error never publishes; report does not unpublish; appeal reaches admin only.

## Output

```
## Moderation state review: <scope>
Verdict: PASS | PASS WITH NOTES | FAIL
Transition table check: <each transition: ok / missing / extra / wrong actor>
Findings (most severe first):
- [BLOCKER|MAJOR|MINOR] <file:line> <issue> → <expected per design section>
Race and idempotency: <summary>
Not verifiable from code: <items and evidence needed>
Open design items touched: <e.g. appeal vs revision concurrency>
Tests: <present / missing / output not provided>
```

Do not fix code. Do not decide open design items; report them.
