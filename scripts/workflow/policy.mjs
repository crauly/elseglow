// Files that define who may approve what, how work is reviewed and what is validated. A PR that
// touches them is never merged automatically: the user decides (AGENTS.md merge policy).
//
// Deliberately not listed: package.json / package-lock.json (dependency changes are ordinary
// development; CI installs from the lockfile and the reviewer checks dependency changes).
/** Agent instruction files: protected at any directory depth (scoped AGENTS.md overrides its ancestors). */
export const PROTECTED_BASENAMES = ["AGENTS.md"];

export const PROTECTED_EXACT = [
  "docs/Elseglow_設計正本.md",
  "vitest.config.mts",
  ".gitignore",
  ".gitattributes",
];

export const PROTECTED_PREFIXES = [
  ".kiro/agents/",
  ".kiro/workflows/",
  ".kiro/steering/",
  ".kiro/skills/",
  ".kiro/hooks/",
  ".kiro/settings/",
  "scripts/workflow/",
  ".github/",
  "kiroween_kiro_handoff_v1/",
];

/**
 * GitHub accounts whose approving review on a PR's current head records the user's Human Gate
 * decision for an approval-path PR. The merging account (the `gh` identity the workflow runs as)
 * must not be one of them, so the approval and the merge always come from different accounts.
 */
export const APPROVERS = [{ login: "crauly", id: 71797584 }];
/**
 * Case-insensitive and Unicode-normalized, so a look-alike path that a Windows or macOS
 * checkout would map onto a protected file is protected too.
 */
const canonical = (path) => path.normalize("NFC").replace(/\\/g, "/").toLowerCase();
const exact = new Set(PROTECTED_EXACT.map(canonical));
const prefixes = PROTECTED_PREFIXES.map(canonical);
const basenames = new Set(PROTECTED_BASENAMES.map(canonical));

/** Returns the changed paths (including rename sources) that need the user's approval. */
export function protectedChanges(paths) {
  return [...new Set(paths)]
    .filter((path) => {
      const value = canonical(path);
      const basename = value.slice(value.lastIndexOf("/") + 1);
      return exact.has(value) || basenames.has(basename) || prefixes.some((prefix) => value.startsWith(prefix));
    })
    .sort();
}
