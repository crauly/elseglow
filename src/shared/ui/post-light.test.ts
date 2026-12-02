import { describe, expect, it } from "vitest";
import { POST_STATUSES } from "@/shared/posts/api";
import { postLightFor } from "./post-light";

describe("post delivered light", () => {
  it("plays for an accepted post that is reviewing, held or published, and never for a rejection", () => {
    const lit = POST_STATUSES.filter(postLightFor);
    expect(lit).toEqual(["reviewing", "published", "held"]);
    expect(postLightFor("rejected")).toBe(false);
  });
});
