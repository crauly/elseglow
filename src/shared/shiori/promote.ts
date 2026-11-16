import { parseShioriEntries } from "./entries";

type Raw = Record<string, unknown> & { id: string };

const isRaw = (value: unknown): value is Raw =>
  typeof value === "object" && value !== null && !Array.isArray(value) && "id" in value && typeof value.id === "string";

/** The entries as written in the file, after the whole list has passed the schema. */
function checked(data: unknown): Raw[] {
  parseShioriEntries(data);
  if (!Array.isArray(data) || !data.every(isRaw)) throw new Error("A content file must be a list of entries.");
  return data;
}

/**
 * Moves the named candidates to the end of the approved list, exactly as written (ADR-003 5.5).
 * Both lists are validated before and after; an id that is not a candidate, or already approved,
 * stops it. The entries are moved as file data, not as parsed values, so their key order and
 * everything else stay as checked, and the other entries are not rewritten.
 * Used by `npm run content:promote` after the user has approved those entries on a data PR.
 */
export function promoteEntries(approvedData: unknown, candidateData: unknown, ids: readonly string[]): { approved: Raw[]; candidates: Raw[] } {
  const approved = checked(approvedData);
  const candidates = checked(candidateData);
  if (ids.length === 0) throw new Error("Name at least one candidate id.");
  if (new Set(ids).size !== ids.length) throw new Error("An id is named twice.");
  const approvedIds = new Set(approved.map((entry) => entry.id));
  const moving: Raw[] = [];
  for (const id of ids) {
    if (approvedIds.has(id)) throw new Error(`Already approved: ${id}`);
    const entry = candidates.find((candidate) => candidate.id === id);
    if (!entry) throw new Error(`Not a candidate: ${id}`);
    moving.push(entry);
  }
  return {
    approved: checked([...approved, ...moving]),
    candidates: checked(candidates.filter((entry) => !ids.includes(entry.id))),
  };
}
