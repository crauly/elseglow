# Elseglow

**Elseglow** · ひと灯り — *A little light can brighten someone's heart.*

Elseglow is a mobile-first web app for reading short, anonymous posts about small joys, discoveries and gratitude, met by chance. Readers can send a fixed, gentle thank-you. It is not a place to ask for advice, and it has no profiles, followers, comments, rankings or public counts.

Built for Kiroween 2026 with Kiro.

## What it does

- **Read without signing in.** A random feed of published posts (old ones too), with no author, time or reaction count.
- **Write.**
  - Short posts with a point limit (30 points by default, set by moderators) on one of six provided backgrounds.
  - Emoji, kaomoji and links are caught before review, and the text is kept.
- **Pre-publication review.**
  - Each post is checked against versioned, operator-owned rules, with three outcomes: publish, reject (with the criterion and a kind explanation), or hold for a moderator.
  - An AI failure never publishes anything.
  - Rejected posts can be rewritten, or an AI rejection can be appealed to a moderator.
- **Thank-yous and reports.**
  - Fixed phrases only, once per reader and post by default. Only the author sees them, batched, without names or numbers.
  - Reports never unpublish by themselves: a moderator decides.
- **Moderation.** Held posts, appeals and reports with their history; publish, reject or unpublish; settings and rule versions. Every decision is checked against the database role.
- **Japanese and English.**
  - The whole UI is available in both languages.
  - A post written in one language is shown translated to readers of the other. The original is one tap away, and the screen says which one you are reading.
  - When no translation is available, the original is shown with its language.
- **Accounts without names or e-mail.**
  - Signing in uses a secp256k1 key made in your browser, proven by challenge-response.
  - The key is kept encrypted with your passphrase (PBKDF2 + AES-GCM) and can be saved as a backup file and restored on another device.
  - No name, e-mail or phone number is collected. This keeps stored data minimal; it is not a claim that nothing can leak.

## Stack

Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, PostgreSQL 17 (Supabase in production) through a least-privilege runtime role, `postgres.js`, `zod`, `@noble/curves` and Vitest.

## Run locally

Requirements: Node.js ≥ 22.12 and Docker.

```bash
npm ci
npm run test:db:up                       # PostgreSQL 17 on 127.0.0.1:54329
MIGRATION_DATABASE_URL=postgres://postgres:postgres@127.0.0.1:54329/postgres npm run db:migrate
```

Running the app needs a database where the `app_runtime` role can log in. See `docs/database.md`. Start it with:

```bash
DATABASE_URL=postgres://app_runtime:<password>@127.0.0.1:54329/postgres \
APP_ORIGIN=http://localhost:3000 \
MODERATION_PROVIDER=local-fake TRANSLATION_PROVIDER=local-fake \
npm run dev
```

`local-fake` providers are deterministic stand-ins for development and tests, and they are refused in production. With the providers unset, every review fails safe (the post stays unpublished) and every translation falls back to the original.

### AI review and translation with Gemini

For the hackathon demo, both providers can use the Gemini API free quota with Gemini 3.1 Flash-Lite:

```bash
MODERATION_PROVIDER=gemini TRANSLATION_PROVIDER=gemini GEMINI_API_KEY=<key> npm run dev
```

- The free quota is an unpaid service. Google may use what is sent and returned to improve its products, and people may review it. Use it only with test posts that contain no personal or confidential information.
- Costs nothing without a billing account on the key's Cloud project. When the free quota runs out, the API answers 429: reviews stay `reviewing` and translations show the original. Nothing retries automatically, and nothing switches to a paid tier.
- The model receives only the post text with its language, and for review the pinned rule version. It never receives ids, accounts or other posts. Requests are sent with `store: false`.
- Every answer is validated strictly. A malformed answer never publishes a post and never replaces the original.
- Translation calls are limited per server instance: 20 per minute, and a failed post is not retried for 10 minutes.

## Tests

```bash
npm run typecheck
npm run lint
npm test                                  # unit
TEST_DATABASE_URL=postgres://postgres:postgres@127.0.0.1:54329/postgres npm run test:integration
npm run build
```

The integration tests run against a real PostgreSQL. They cover:
- the authorization, state-machine, concurrency and deletion rules;
- the database permissions of the runtime role;
- the Route Handlers.

CI runs the same steps on every pull request (`.github/workflows/ci.yml`).

## Trying it (test sign-in)

1. Open **Sign in or start** at the top of the page.
2. Enter a passphrase of 12 characters or more and choose **Create a key and start**. A backup file is downloaded.
3. To try another device, open the app in a fresh browser profile. Choose **Restore from a backup**, pick that file and enter the passphrase. A restore never creates a new account.
4. Switch **日本語 / English** at the top to see the UI and the posts in the other language.

Moderator access is granted only through the operator's database path (`npm run db:promote-admin`, see `docs/database.md`). There is no public way to become a moderator.

## How Kiro was used

The `.kiro/` directory is part of the repository:
- `steering/`: product, architecture, coding standards and workflow;
- `specs/`: one task list per implementation step;
- `skills/`: auth-boundary, moderation-state and acceptance reviews;
- `agents/`: an implementation agent and a read-only reviewer agent;
- `workflows/`: the delivery cycle (implement → independent Kiro review → PR → Codex review → fixes → gated merge).

Screens were checked in a browser through the Playwright MCP server. What was actually used, and how each step was verified, is recorded in `docs/kiro-harness-evidence.md`.

The design source is `docs/Elseglow_設計正本.md`, and the provided assets are in `kiroween_kiro_handoff_v1/`.

## Not done yet (owner decisions)

- The Gemini providers are implemented but not connected to a deployment. Setting the key on a deployment is a separate approval. A paid tier would be needed before real users, with a target of USD 5 per month, and it is not set up.
- Not deployed. Hosting, the judging URL, the video and the hackathon submission are still open.
- The open-source license is not chosen yet.
