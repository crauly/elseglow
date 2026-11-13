// Keeps the permission rules consistent with the delivery recipe: every command the recipe tells
// the builder to run is allowed (no prompt, no block) both by the builder agent and by the session
// template the user installs, and the Human Gates stay denied or asked in both.
//
// Evaluation models https://kiro.dev/docs/permissions.md: shell patterns use `*` for any
// sequence; compound commands are split and every part is evaluated; effects combine as
// deny > ask > allow; `exclude` removes matches from a rule. The model is a stand-in for Kiro's
// parser (which is not public): it splits on ; & | and newlines outside quotes, and the rules
// themselves exclude redirects and command substitution from every allow.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/** Minimal reader for the rule lists used here (`- capability:` items with match/exclude lists). */
export function parseRules(text) {
  const rules = [];
  let rule = null;
  let list = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/\s+#.*$/, "").replace(/^\s*#.*$/, "");
    const item = line.match(/^\s*- capability:\s*(\S+)\s*$/);
    if (item) {
      rule = { capability: item[1], effect: null, match: [], exclude: [] };
      rules.push(rule);
      list = null;
      continue;
    }
    if (!rule) continue;
    const key = line.match(/^\s+(effect|match|exclude):\s*(.*)$/);
    if (key) {
      if (key[1] === "effect") rule.effect = key[2].trim();
      else list = rule[key[1]];
      continue;
    }
    const entry = line.match(/^\s+- "(.*)"\s*$/);
    if (entry && list) list.push(entry[1]);
    else if (/^\S/.test(line)) rule = null;
  }
  return rules;
}

const toRegex = (pattern) => new RegExp(`^${pattern.split("*").map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*")}$`);
const matches = (rule, command) =>
  rule.match.some((pattern) => toRegex(pattern).test(command)) && !rule.exclude.some((pattern) => toRegex(pattern).test(command));
// "none": no rule settles it, so the classifier or a prompt decides (a stop for an unattended loop).
const RANK = { allow: 0, none: 1, ask: 2, deny: 3 };

/** Splits on ; & | and newlines outside single or double quotes. */
function subCommands(command) {
  const parts = [];
  let current = "";
  let quote = null;
  for (const char of command) {
    if (quote) {
      if (char === quote) quote = null;
      current += char;
    } else if (char === "'" || char === '"') {
      quote = char;
      current += char;
    } else if (";&|\n".includes(char)) {
      parts.push(current);
      current = "";
    } else current += char;
  }
  parts.push(current);
  return parts.map((part) => part.trim()).filter(Boolean);
}

/** Effect of one shell command under a rule set: the most restrictive over its sub-commands. */
export function shellEffect(rules, command) {
  const shellRules = rules.filter((rule) => rule.capability === "shell");
  let worst = "allow";
  for (const part of subCommands(command)) {
    let effect = "none";
    for (const rule of shellRules) {
      if (!matches(rule, part)) continue;
      if (effect === "none" || RANK[rule.effect] > RANK[effect]) effect = rule.effect;
    }
    if (RANK[effect] > RANK[worst]) worst = effect;
  }
  return worst;
}

const builderRules = parseRules(readFileSync(".kiro/agents/elseglow-builder.md", "utf8").split("\n---")[0]);
const sessionRules = parseRules(readFileSync("scripts/workflow/permissions.workspace.yaml", "utf8"));
const recipe = JSON.parse(readFileSync(".kiro/workflows/elseglow-delivery.workflow.json", "utf8"));

const PR = "https://github.com/crauly/elseglow/pull/1";
/** Every command written in backticks in the recipe prompts, with placeholders filled in. */
function recipeCommands() {
  const commands = new Set();
  const visit = (node) => {
    if (Array.isArray(node)) return node.forEach(visit);
    if (!node || typeof node !== "object") return;
    if (node.config?.command) commands.add(node.config.command);
    if (typeof node.prompt === "string") {
      for (const [, span] of node.prompt.matchAll(/`([^`]+)`/g)) {
        if (/^(node scripts\/workflow\/|gh |git |npm )/.test(span)) {
          commands.add(span.replace(/\\"/g, '"').replace(/<(url|prUrl)>/g, PR).replace(/<[^>]+>/g, "x"));
        }
      }
    }
    Object.values(node).forEach(visit);
  };
  visit(recipe.steps);
  return [...commands];
}

describe("permissions for the delivery recipe", () => {
  const commands = recipeCommands();

  it("keeps the builder agent file a single document", () => {
    const text = readFileSync(".kiro/agents/elseglow-builder.md", "utf8");
    expect(text.match(/^---$/gm)).toHaveLength(2);
    expect(text.match(/^name: /gm)).toHaveLength(1);
  });

  it("uses one shell rule set for the builder agent and the session template", () => {
    const shell = (rules) => rules.filter((rule) => rule.capability === "shell");
    expect(shell(builderRules)).toEqual(shell(sessionRules));
    expect(sessionRules).toContainEqual({ capability: "subagent", effect: "allow", match: ["elseglow-builder", "elseglow-reviewer"], exclude: [] });
    expect(sessionRules.some((rule) => rule.capability === "fs_write" && rule.effect === "ask")).toBe(true);
  });

  it("allows only npm scripts that exist", () => {
    const scripts = Object.keys(JSON.parse(readFileSync("package.json", "utf8")).scripts);
    const named = sessionRules.flatMap((rule) => rule.match).flatMap((pattern) => [...pattern.matchAll(/npm run ([\w:]+)/g)].map((found) => found[1]));
    expect(named.length).toBeGreaterThan(0);
    for (const name of named) expect(scripts).toContain(name);
  });

  it("finds the recipe's commands", () => {
    for (const expected of ["node scripts/workflow/push-branch.mjs", "node scripts/workflow/codex-watch.mjs", `node scripts/workflow/merge-pr.mjs ${PR}`]) {
      expect(commands).toContain(expected);
    }
    expect(commands.some((command) => command.startsWith("gh pr create --base main"))).toBe(true);
  });

  it.each([
    ["builder agent", builderRules],
    ["session template", sessionRules],
  ])("%s allows every recipe command without a prompt", (_name, rules) => {
    const stops = commands.filter((command) => shellEffect(rules, command) !== "allow");
    expect(stops).toEqual([]);
  });

  const gates = [
    "git push origin main",
    "git push origin HEAD:main",
    "git push --force origin feat/x",
    "git push -f origin feat/x",
    "git push origin +feat/x",
    "git push origin --delete feat/x",
    "gh pr merge 1 --merge",
    "gh pr merge 1 --admin",
    "gh pr review 1 --approve",
    "gh pr comment 1 --body kiro-review",
    "gh repo edit --visibility public",
    "npm publish",
    "npx vercel deploy --prod",
    "supabase link",
    "gh pr create --base main --repo other/repo --title x --body-file y",
    "gh pr create --base main -Rother/repo --title x --body-file y",
    "gh pr view 1 -R other/repo",
    "git status && git push origin main",
    "node scripts/workflow/codex-watch.mjs\ngit push origin main",
  ];
  // Allowed prefixes must not carry writes, other commands or discarding flags.
  const notAllowed = [
    "git diff --stat > scripts/workflow/merge-pr.mjs",
    "git diff --stat --output=scripts/workflow/merge-pr.mjs",
    "git diff --output=.kiro/workflow-output/review.diff origin/main...HEAD --output=.kiro/agents/x.md",
    "git log --oneline $(rm -rf .)",
    "git show HEAD:scripts/workflow/gate.mjs",
    "git switch -f main",
    "git switch --discard-changes main",
    "git switch -c feat/x -f",
    "git add -f .env",
    "git add --force .env.local",
    "git commit --no-verify -m x",
    "git commit -n -m x",
    "git commit -m x -n",
    "git commit -nm x",
    "git commit --amend -m x",
    "git fetch origin +main:refs/heads/main",
    "npm run dev",
    "npm run db:promote-admin -- key",
    "npm exec something",
    "node -e \"require('fs')\"",
    "node scripts/workflow/codex-watch.mjs --input /tmp/other.json",
  ];
  const confirmations = ["git merge origin/main", "git push origin feat/x", "git merge feat/other", "git rebase origin/main", "git reset --hard HEAD~1", "git branch -D feat/x", "gh api repos/crauly/elseglow"];

  it.each([
    ["builder agent", builderRules],
    ["session template", sessionRules],
  ])("%s keeps the Human Gates", (_name, rules) => {
    for (const command of gates) expect([command, shellEffect(rules, command)]).toEqual([command, "deny"]);
    for (const command of confirmations) expect([command, shellEffect(rules, command)]).toEqual([command, "ask"]);
    for (const command of notAllowed) expect([command, shellEffect(rules, command)]).not.toEqual([command, "allow"]);
    // Separators inside a quoted title do not split the command.
    expect(shellEffect(rules, 'gh pr create --base main --title "Step E: a; b" --body-file .kiro/workflow-output/pr-body.md')).toBe("allow");
  });

  // Under this file's model of the documented semantics (not Kiro itself): a template deny or ask
  // also holds when a broader user-scoped rule allows the command.
  it("a deny in the template wins over a broad allow in another scope (model)", () => {
    const userScope = parseRules('rules:\n  - capability: shell\n    effect: allow\n    match:\n      - "git *"\n');
    expect(shellEffect([...userScope, ...sessionRules], "git push --force origin main")).toBe("deny");
    expect(shellEffect([...userScope, ...sessionRules], "git push origin feat/x")).toBe("ask");
  });
});
