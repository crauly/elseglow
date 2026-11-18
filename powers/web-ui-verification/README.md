# web-ui-verification power

Agent Plugins format power for Kiro. It pairs one skill (`skills/web-ui-verification`) with a pinned Playwright MCP server (`mcp.json`).

- Loads on demand: Kiro activates the power when a request matches its keywords. The Playwright server is managed by the power and is not written to `~/.kiro/settings/mcp.json`.
- Scope limits: the server runs `--isolated` (no persistent profile), accepts only `localhost:3000`, `127.0.0.1:3000` and `https://elseglow.vercel.app` (production is read-only by the skill's rules), and writes captures to `.kiro/workflow-output/ui-verification/` (gitignored).
- Permissions: tool calls use the normal Kiro permission settings. The power grants nothing extra.

## What is enforced and what is not

- Enforced by the server flags: no persistent browser profile, requests only to the three allowed origins.
- Rule-based, not technical: production is read-only because the skill says so. Playwright MCP has no read-only mode. The session's tool permission prompts remain the control; do not auto-approve browser tools. To harden this, the user can add `ask` rules for the click, type, fill, select, upload and run-code tools of the power's server in the workspace `permissions.yaml` (outside the repository).

## Install (local folder)

Kiro IDE: Powers panel, Add Custom Power, Import power from a folder, select this directory (`powers/web-ui-verification`).

## Platform note

`mcp.json` starts the server with `cmd /c npx` for Windows. On macOS or Linux set `"command": "npx"` and remove the leading `"/c"` and `"npx"` entries from `args`, so `args` starts with `"-y"`.

## Avoiding a duplicate Playwright server

Do not edit the user-level `~/.kiro/settings/mcp.json`: it applies to every project. A workspace `.kiro/settings/mcp.json` overrides it for this repository only, so disable `playwright` there (`"disabled": true`). Agents that list `@playwright` in `tools` (for example `.kiro/agents/elseglow-builder.md`) must then reference the power's server. Do this after the power is installed and its server name is confirmed from the session's tool list.

## Update

Change the pinned `@playwright/mcp` version deliberately and record the check in the PR description.
