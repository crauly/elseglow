import { describe, expect, it } from "vitest";
import { parseServerEnv } from "./env";

const DATABASE_URL = "postgres://app_runtime:secret-value@db.example:5432/app";

describe("parseServerEnv", () => {
  it("normalizes APP_ORIGIN to an origin", () => {
    expect(parseServerEnv({ DATABASE_URL, APP_ORIGIN: "https://elseglow.example/path" }).APP_ORIGIN).toBe(
      "https://elseglow.example",
    );
    expect(parseServerEnv({ DATABASE_URL, APP_ORIGIN: "http://localhost:3000" }).APP_ORIGIN).toBe(
      "http://localhost:3000",
    );
  });

  it("requires https outside localhost", () => {
    expect(() => parseServerEnv({ DATABASE_URL, APP_ORIGIN: "http://elseglow.example" })).toThrow(/APP_ORIGIN/);
  });

  it("names missing or invalid variables without echoing values", () => {
    const run = () => parseServerEnv({ DATABASE_URL: "mysql://u:secret-value@x/y" });
    expect(run).toThrow(/DATABASE_URL, APP_ORIGIN/);
    expect(run).not.toThrow(/secret-value/);
  });
});
