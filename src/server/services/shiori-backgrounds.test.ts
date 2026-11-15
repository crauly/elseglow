import type { ISql } from "postgres";
import { describe, expect, it } from "vitest";
import { builtInBackgrounds } from "@/shared/shiori/backgrounds";
import { shioriBackgroundCandidates } from "./shiori-backgrounds";

// A stand-in for the database client: the repository calls it as a tagged template.
const fakeSql = (answer: () => Promise<unknown>) => (() => answer()) as unknown as ISql;

describe("random pool (SB-01, SB-02)", () => {
  it("is the 5 built-in backgrounds when nothing was added", async () => {
    await expect(shioriBackgroundCandidates(fakeSql(async () => []))).resolves.toEqual(builtInBackgrounds());
  });
  it("is the 5 built-in backgrounds when the list cannot be read", async () => {
    await expect(shioriBackgroundCandidates(fakeSql(() => Promise.reject(new Error("connection refused"))))).resolves.toEqual(builtInBackgrounds());
  });
  it("adds the enabled backgrounds after the built-in ones, served by the public route", async () => {
    const id = "6f1d2c1e-3a5b-4c7d-8e9f-0a1b2c3d4e5f";
    const pool = await shioriBackgroundCandidates(fakeSql(async () => [{ id }]));
    expect(pool).toHaveLength(6);
    expect(pool.at(-1)).toEqual({ id, src: `/shiori/backgrounds/${id}` });
  });
});
