import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { formatShioriContent } from "./content-format";
import type { ShioriEntry } from "./entries";
import { promoteEntries } from "./promote";

const APPROVED = readFileSync("content/shiori/approved.json", "utf8");
const [sample] = JSON.parse(APPROVED) as ShioriEntry[];
if (!sample) throw new Error("approved.json is empty");
const entry = (id: string): ShioriEntry => ({ ...sample, id });

describe("promoteEntries (candidate to approved, ADR-003 5.5)", () => {
  it("moves the named candidates to the end of the approved list, unchanged", () => {
    const candidates = [entry("c1"), entry("c2"), entry("c3")];
    const result = promoteEntries([entry("a1")], candidates, ["c3", "c1"]);
    expect(result.approved.map((item) => item.id)).toEqual(["a1", "c3", "c1"]);
    expect(result.candidates.map((item) => item.id)).toEqual(["c2"]);
    expect(result.approved[1]).toEqual(candidates[2]);
  });

  it.each([
    [[], "Name at least one candidate id"],
    [["c1", "c1"], "An id is named twice"],
    [["zz"], "Not a candidate: zz"],
    [["a1"], "Already approved: a1"],
  ])("refuses %j", (ids, message) => {
    expect(() => promoteEntries([entry("a1")], [entry("c1"), entry("a1")], ids)).toThrow(message);
  });

  it("moves file data as written, so the approved file only grows at the end", () => {
    // Key order as in a hand-written candidate, unlike the schema's order.
    const candidate = { id: "c1", record: sample.record, era: sample.era, work: sample.work, author: sample.author, translation: sample.translation, original: sample.original };
    const result = promoteEntries(JSON.parse(APPROVED), [candidate], ["c1"]);
    expect(Object.keys(result.approved.at(-1) ?? {})).toEqual(Object.keys(candidate));
    const written = formatShioriContent(result.approved);
    // Every existing line stays as it was; the moved entry is added before the closing bracket.
    expect(written.startsWith(APPROVED.slice(0, APPROVED.lastIndexOf("\n  }") + 4))).toBe(true);
  });

  it("refuses a candidate that breaks the schema", () => {
    expect(() => promoteEntries([entry("a1")], [{ ...entry("c1"), translation: "" }], ["c1"])).toThrow();
  });
});
