// Files that define who may approve what. A PR that touches them is never merged automatically:
// the user decides (AGENTS.md §4, workflow.md "Merge policy"). Keep this list in one place.
export const PROTECTED_EXACT = [
  "AGENTS.md",
  "docs/Elseglow_設計正本.md",
  ".kiro/steering/workflow.md",
  ".kiro/steering/project.md",
  ".kiro/steering/architecture.md",
];

export const PROTECTED_PREFIXES = [
  ".kiro/agents/",
  ".kiro/workflows/",
  "scripts/workflow/",
  ".github/",
  "kiroween_kiro_handoff_v1/",
];

/** Returns the changed paths (including rename sources) that need the user's approval. */
export function protectedChanges(paths) {
  return [...new Set(paths)]
    .filter((path) => PROTECTED_EXACT.includes(path) || PROTECTED_PREFIXES.some((prefix) => path.startsWith(prefix)))
    .sort();
}
