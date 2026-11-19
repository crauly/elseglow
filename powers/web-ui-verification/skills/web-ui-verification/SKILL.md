---
name: web-ui-verification
description: Verify and improve web UI and UX in a real browser. Use when fixing or reviewing layout, spacing, responsive behavior, text contrast, ja/en display, backgrounds, visual regressions, console errors or accessibility of a page, and when a before/after comparison of a UI change is needed.
compatibility: Needs the web-ui-verification power (pinned Playwright MCP). Local checks need a dev server on http://localhost:3000; production checks are read-only on https://elseglow.vercel.app. Code Intelligence reference search needs a language server (TypeScript).
metadata:
  version: "1.2.1"
---

# Web UI verification

Work from what the real browser shows, not from what the code suggests. Change only what the evidence points to, and prove the change with the same checks that found the problem.

## Boundaries (read first)

- Allowed origins: `http://localhost:3000`, `http://127.0.0.1:3000` and the official production site `https://elseglow.vercel.app`. The bundled Playwright server rejects other origins (a convenience limit, not a security boundary: do not try to get around it). Never open Supabase, the Vercel dashboard or any other service. Needing one is a Human Gate: stop and ask.
- Local site: change-and-verify work is allowed. Use only throwaway local accounts. Before any local write (register, post, thank-you, report), check that `DATABASE_URL` in the local environment points to a local database (`localhost` or `127.0.0.1`), without printing its value. If it does not, or you cannot tell, stop and ask: the local server would write to the shared Supabase project.
- Never read or print cookies, `localStorage`, `sessionStorage` or IndexedDB (the local origin keeps the encrypted private key there), and do not paste cookies, headers or tokens from network captures into reports.
- Production site is read-only observation (see "Production: read-only"). Fixes are always made and verified locally, never against production.
- Never type a real private key, passphrase or backup file into the browser, and never save them in screenshots or notes.
- Captures are saved outside the repository, in the installed power's folder: `<power root>/.kiro/workflow-output/ui-verification/` (in Kiro IDE on this setup, `~/.kiro/powers/installed/web-ui-verification/`). Relative paths, including `filename`, resolve against the power root, not the workspace. Always pass `filename` as `.kiro/workflow-output/ui-verification/<name>` so every capture lands in that one folder. Refer to captures in reports by the path the tool response returns. Do not copy them into the repository or commit them. An uninstall and reimport did not remove the folder (checked 2026-11-19), so old captures stay until someone deletes them.
- Do not edit provided images in `kiroween_kiro_handoff_v1/`; adjust only placement, cropping and readability.
- Tool calls follow the session's normal permission settings. Do not ask to widen them.
- Fixes follow `.kiro/steering/` (ja/en catalogs, no hard-coded UI strings, mobile first, Server Components by default). Fix the cause in the code that owns it. Do not add a UI-only workaround for a server rule.

## Production: read-only

This is a rule you follow, not a technical block: `--allowed-origins` limits which sites the browser reaches, not what it does there. Tool calls still go through the session's permission prompts; never ask to auto-approve them for production.

On `https://elseglow.vercel.app` use only reading tools: `browser_navigate` to GET pages, `browser_resize`, `browser_snapshot`, `browser_take_screenshot`, `browser_console_messages`, `browser_network_requests`, `browser_find`, and `browser_evaluate` for reading computed styles and sizes. `browser_click` is allowed only on an `<a href>` link that stays within the origin; otherwise navigate by URL. Never use `browser_type`, `browser_fill_form`, `browser_press_key` on a field, `browser_select_option`, `browser_file_upload`, `browser_drag`, `browser_drop`, `browser_run_code_unsafe`, or `browser_click` on a button. Stop and ask the user if a page asks for sign-in, or the URL is under `/admin` or `/api`. Do not:

- sign in, register, restore a key or open any admin page;
- fill or submit a form, post, send a thank-you, report, delete, appeal or change a setting;
- call an API with `browser_evaluate`, or change cookies, storage or the DOM;
- load test, loop requests or crawl; make the fewest page loads that answer the question.

If the check needs a signed-in state or any write, reproduce it locally instead. Name production captures `prod-<page>-<viewport>-<lang>` (same folder prefix) and state in the report that they come from production, with the date. The public feed shows random published posts, so compare layout and behavior, not post text.

## Step 1: Fix the scope

State in one line the target (local or production), the page or component, the viewport(s), the language(s) and the logged-in or logged-out state to check. A fix may only touch that scope. If the problem looks wider, report it instead of fixing it.

## Step 2: Observe the current state (before)

1. For a local target, check the dev server answers on port 3000. If it does not, ask the user to start it or run `npm run dev` as a background process. A production capture may serve as the "before" for a problem seen in production; take the "after" locally and say that the two come from different environments.
2. Write the capture plan (see "Choosing captures"): for each problem or question in scope, the one or two captures that can show it. Capture nothing outside the plan.
3. `browser_resize` to the first viewport in scope, then `browser_navigate` to the page. Mobile first (390x844), then desktop (1280x800), only if the scope includes it.
4. Take the planned captures, saved as `.kiro/workflow-output/ui-verification/before-<page>-<viewport>-<lang>.<ext>` (see Boundaries).
5. Repeat only for the languages, viewports and states in scope.

Read `references/checklist.md` for what to look for.

## Choosing captures

Each capture costs context. Pick by purpose, use the narrowest form, and take each one once per page state.

| Purpose | Capture | Narrow form |
|---|---|---|
| Visual: layout, spacing, overflow, contrast, backgrounds, brand | `browser_take_screenshot` | Viewport by default; `target` for one element; `fullPage` only when the problem is below the fold |
| Structure: headings, landmarks, names, order, focus, `lang`, text present or absent | `browser_find` with `text` or `regex` | `browser_snapshot` with `target` or `depth` only when you need the tree; full snapshot at most once per page state |
| Size or computed style of one element | `browser_evaluate` (read only) | One element, the properties you need |
| Script errors, hydration, missing translation keys | `browser_console_messages` | `level: "error"`; `"warning"` only if errors do not explain the problem |
| Failed or unexpected requests, slow or missing data | `browser_network_requests` | Default (static assets excluded); `filter` for the request in question; `browser_network_request` for one entry |

Rules:

- `browser_navigate` already returns the page URL and title, and a link to a saved snapshot file. Do not call `browser_snapshot` just to confirm the page loaded. Search the saved file or use `browser_find` instead of loading it whole.
- Console and network lists cover the time since the last navigation. Read them once, after the page has settled, not after every action.
- Do not re-take a capture whose page state has not changed. Do not poll; use `browser_wait_for` once with the expected text or a short time.
- Add a capture outside the plan only when the planned ones contradict each other or point to a cause they cannot show. Say why in the report.
- Use `filename` (in the form given under Boundaries) on any capture whose content you need only as evidence, so it is saved to a file instead of returned in full.

## Step 3: Identify the problem from evidence

Write each problem as: what is wrong, where (selector or accessible name), which capture shows it (screenshot, snapshot or find result, console message, network entry), and what the expected behavior is according to the design. Use `browser_evaluate` only to read computed styles or sizes of the element in question, never to change the page or call APIs. Discard guesses that no evidence supports.

## Step 4: Locate the code with Code Intelligence

Use Kiro's built-in `code` tool, not broad text search. Symbol search, document symbols and AST pattern search are built in (tree-sitter) and need no language server. Find references and diagnostics need a language server (TypeScript).

1. Symbol search for the component or function named by the DOM or the page route (for example the component rendering the failing element).
2. Document symbols to see the structure of the file before reading it.
3. Find references (LSP) to see every place that renders or uses it. Find the message catalog key for any text involved.
4. Pattern search (AST) when the same construct may repeat, for example every use of one class pattern.
5. Diagnostics (LSP) for the files you will edit.

Read only the located files. If no language server is available, say so. Fall back to AST pattern search and `grep` for references, and to `npm run typecheck` and `npm run lint` (Step 6) for diagnostics.

## Step 5: Fix, narrowly

Edit only the code that causes a problem from Step 3. No unrelated cleanup, no new dependencies, no change to behavior outside the scope. Keep both ja and en catalogs in step.

## Step 6: Verify only what changed

1. Reload and repeat only the captures that showed each problem in Step 3, in the same narrow form, for the affected page, viewports and languages, saved as `.kiro/workflow-output/ui-verification/after-<page>-<viewport>-<lang>.<ext>`.
2. Re-check each problem against its own evidence. Read `browser_console_messages` with `level: "error"` once to confirm no new errors.
3. Check neighbours of the changed code that Step 4 found by references, with the single capture that would show a regression there (usually one screenshot).
4. Run the project's checks that cover the edited files (type check, lint, the unit tests of that area) once. Do not run unrelated suites.

## Step 7: Compare and report

Report in this form:

| Problem | Before (file) | After (file) | Result |
|---|---|---|---|

Then list: files changed, checks run with their actual output, anything not verified and why, and problems found outside the scope. Record real use of this skill and the Playwright MCP in `docs/kiro-harness-evidence.md` only when the task asks for evidence. Never claim a fix works without an after capture.

If a fix needs a decision about product behavior, copy or the approved design, stop and ask the user.
