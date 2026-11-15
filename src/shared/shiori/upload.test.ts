import { describe, expect, it } from "vitest";
import { MESSAGES } from "@/shared/i18n/messages";
import { SHIORI_IMAGE_PROBLEMS, SHIORI_UPLOAD_MAX_BYTES, fitsUploadLimit, uploadOutcome } from "./upload";

describe("size check before sending (SB-13)", () => {
  it("accepts up to 3 MB and nothing empty", () => {
    expect(fitsUploadLimit(SHIORI_UPLOAD_MAX_BYTES)).toBe(true);
    expect(fitsUploadLimit(SHIORI_UPLOAD_MAX_BYTES + 1)).toBe(false);
    expect(fitsUploadLimit(0)).toBe(false);
  });
  it("treats a 413 from the platform like the browser check", () => {
    expect(uploadOutcome(413, null)).toEqual({ kind: "refused", problem: "image_too_large" });
    expect(uploadOutcome(413, { error: "payload_too_large" })).toEqual({ kind: "refused", problem: "image_too_large" });
  });
});

describe("server answers", () => {
  it("maps added, duplicate, refused and anything else", () => {
    expect(uploadOutcome(201, {})).toEqual({ kind: "added" });
    expect(uploadOutcome(200, {})).toEqual({ kind: "duplicate" });
    expect(uploadOutcome(422, { error: "validation_failed", rules: ["image_animated"] })).toEqual({ kind: "refused", problem: "image_animated" });
    expect(uploadOutcome(409, { error: "conflict", rules: ["background_limit"] })).toEqual({ kind: "refused", problem: "background_limit" });
    expect(uploadOutcome(422, { error: "validation_failed" })).toEqual({ kind: "failed" });
    expect(uploadOutcome(422, { rules: ["something_else"] })).toEqual({ kind: "failed" });
    expect(uploadOutcome(500, null)).toEqual({ kind: "failed" });
  });
  it.each(["ja", "en"] as const)("has a gentle message for every problem in %s", (locale) => {
    for (const problem of SHIORI_IMAGE_PROBLEMS) {
      expect(MESSAGES[locale][`adminShioriProblem_${problem}`].length).toBeGreaterThan(10);
    }
  });
});
