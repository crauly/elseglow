// Keeps the context split consistent: the delivery cycle loads on demand in a normal session but
// always for the builder and reviewer, and nothing points at a section that moved.
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path) => readFileSync(path, "utf8");
const frontMatter = (text) => (text.startsWith("---\n") || text.startsWith("---\r\n") ? text.split(/\r?\n---/)[0] : "");

describe("steering inclusion", () => {
  it("loads the delivery cycle on demand, with a name and a description", () => {
    const head = frontMatter(read(".kiro/steering/delivery-cycle.md"));
    expect(head).toMatch(/^inclusion: auto$/m);
    expect(head).toMatch(/^name: delivery-cycle$/m);
    expect(head).toMatch(/^description: .*(PR|merge).*$/m);
  });

  it("keeps the other steering files always included", () => {
    for (const name of readdirSync(".kiro/steering").filter((file) => file !== "delivery-cycle.md")) {
      expect(frontMatter(read(`.kiro/steering/${name}`)), name).toMatch(/^inclusion: always$/m);
    }
  });

  it.each([".kiro/agents/elseglow-builder.md", ".kiro/agents/elseglow-reviewer.md"])("gives %s every steering file", (agent) => {
    expect(frontMatter(read(agent))).toContain("- file://.kiro/steering/*.md");
  });
});

describe("references to the delivery cycle", () => {
  it("keeps the merge policy, Human Gate setup and permissions in delivery-cycle.md", () => {
    const text = read(".kiro/steering/delivery-cycle.md");
    for (const heading of ["**Merge policy:**", "**Approval-path merges", "**Permissions:**", "**Pushes:**", "**Kiro verdict on the PR:**"]) {
      expect(text).toContain(heading);
    }
  });

  it("points workflow.md to it instead of repeating it", () => {
    const text = read(".kiro/steering/workflow.md");
    expect(text).toContain(".kiro/steering/delivery-cycle.md");
    expect(text).not.toContain("**Merge policy:**");
  });

  it.each([
    ["AGENTS.md", '`.kiro/steering/delivery-cycle.md` ("Approval-path merges")'],
    ["scripts/workflow/merge-gate.mjs", 'delivery-cycle.md "Merge policy"'],
  ])("%s names the file that holds the moved section", (file, reference) => {
    expect(read(file)).toContain(reference);
  });

  it.each([".kiro/agents/elseglow-builder.md", "scripts/workflow/permissions.workspace.yaml", "AGENTS.md", "scripts/workflow/merge-gate.mjs"])(
    "%s has no reference to a section that left workflow.md",
    (file) => {
      expect(read(file)).not.toMatch(/workflow\.md`? \(?"(Delivery cycle|Permissions|Merge policy|Approval-path merges)"/);
    },
  );
});
