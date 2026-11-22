import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { publicRules } from "@/server/services/rules";
import { createTestDatabase, type TestDatabase } from "./test-database";

let database: TestDatabase;

beforeAll(async () => {
  database = await createTestDatabase();
});

afterAll(async () => {
  await database?.drop();
});

describe("public rules page data", () => {
  it("shows the active version's purpose and rule labels in the reader's language, never the AI instructions or examples", async () => {
    const [active] = await database.owner<[{ version: number; policy: { purpose: Record<string, string>; rules: { ja: string; en: string }[]; instructions: string }; examples: { text: string }[] }]>`
      select version, policy, examples from app_private.moderation_rules where status = 'active'
    `;
    for (const locale of ["ja", "en"] as const) {
      const rules = await publicRules(database.runtime, locale);
      expect(rules.version).toBe(active.version);
      expect(rules.purpose).toBe(active.policy.purpose[locale]);
      expect(rules.rules).toEqual(active.policy.rules.map((rule) => rule[locale]));
      expect(rules.formatRules).toHaveLength(3);
      expect(rules.pointLimit).toBeGreaterThan(0);
      expect(Object.keys(rules).sort()).toEqual(["formatRules", "pointLimit", "purpose", "rules", "version"]);
      const shown = JSON.stringify(rules);
      expect(shown).not.toContain(active.policy.instructions);
      for (const example of active.examples) expect(shown).not.toContain(example.text);
    }
  });
});
