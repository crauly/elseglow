# web-ui-verification power

Agent Plugins format power for Kiro. It pairs one skill (`skills/web-ui-verification`) with a pinned Playwright MCP server (`mcp.json`).

- Loads on demand: Kiro activates the power when a request matches its keywords. The Playwright server is managed by the power and is not written to `~/.kiro/settings/mcp.json`.
- Scope limits: the server runs `--isolated` (no persistent profile), accepts only `localhost:3000`, `127.0.0.1:3000` and `https://elseglow.vercel.app` (production is read-only by the skill's rules), and writes captures to `.kiro/workflow-output/ui-verification/` under the installed power's folder (see "Where captures are saved").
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

## Where captures are saved

Captures land in the installed power's folder, not in the workspace: `<power root>/.kiro/workflow-output/ui-verification/`. In Kiro IDE the power root is the installed copy, `~/.kiro/powers/installed/web-ui-verification/`.

Why: Agent Plugins 1.0 (§7.2.1, §9.2) starts a stdio server in the plugin root when `cwd` is omitted and expands only `${PLUGIN_ROOT}` and `${PLUGIN_DATA}`. Kiro's `mcp.json` expands only approved environment variables. Neither offers a workspace-folder variable, so `--output-dir` and the tools' relative `filename` both resolve against the power root. Checked on 2026-11-19: a screenshot and a console file saved with `filename: ".kiro/workflow-output/ui-verification/..."` and the `browser_navigate` snapshot all appeared in the installed power's folder, and none in the workspace.

Consequences: captures can never be committed by accident; read them by the path the tool response returns; old captures stay until deleted by hand (see below). No machine-specific absolute path is configured.

## Versioning

The power uses Semantic Versioning. Keep `plugin.json` `version` and the skill's `metadata.version` equal.

- Patch (`1.2.0` → `1.2.1`): wording or documentation fixes that do not change what the agent does.
- Minor (`1.1.0` → `1.2.0`): new or changed steps, rules or captures; a changed `@playwright/mcp` pin or server flag.
- Major (`2.0.0`): removed or renamed skills or servers, or a change that breaks how agents reference the power.

Change the pinned `@playwright/mcp` version deliberately: run `tools/list` against the new version, confirm every tool and parameter the skill names, and record the check in the PR description.

## Applying an update to the installed power

Kiro installs a copy of this folder. Edits in the repository reach the agent only after the copy is refreshed.

1. Merge the change into `main` and update the local checkout: `git fetch origin`, then `git merge --ff-only origin/main` on `main`.
2. In the Kiro Powers panel, uninstall `web-ui-verification`, then **Add Custom Power** → **Import power from a folder** → select `powers/web-ui-verification` → **Install**. This uninstall-and-reimport route follows the "Install powers" documentation; whether **Check for updates** refreshes a local-folder power has not been verified.
3. Confirm the installed version: `version` in `~/.kiro/powers/installed/web-ui-verification/plugin.json` equals the one in the repository.
4. Start a new session and confirm the tools appear as `plugin::web-ui-verification::tool::playwright::browser_*`, then run one read-only check (for example navigate and `browser_find` on a page) to see that the skill and server load.

Captures were kept across one uninstall and reinstall: on 2026-11-19 an uninstall and reimport replaced the power files but left `.kiro/workflow-output/ui-verification/` in place. Delete old captures by hand when they are no longer needed.
