import type { ISql } from "postgres";
import { describe, expect, it } from "vitest";
import type { AccountId, SessionId } from "@/server/domain/accounts";
import { requireAccount, requireAdmin, resolveActor, type Actor } from "./authorization";

const unreachableSql = new Proxy(() => {}, {
  apply: () => {
    throw new Error("database must not be queried");
  },
}) as unknown as ISql;

const account = (role: "user" | "admin"): Actor => ({
  kind: "account",
  accountId: "a" as AccountId,
  sessionId: "s" as SessionId,
  role,
});

describe("resolveActor", () => {
  it.each([undefined, "", "short", "a".repeat(44), "x".repeat(42) + "!"])(
    "returns anonymous without a query for token %j",
    async (token) => {
      await expect(resolveActor(unreachableSql, token)).resolves.toEqual({ kind: "anonymous" });
    },
  );
});

describe("requireAccount / requireAdmin", () => {
  it("rejects anonymous actors as unauthenticated", () => {
    expect(requireAccount({ kind: "anonymous" })).toEqual({ ok: false, error: { code: "unauthenticated" } });
    expect(requireAdmin({ kind: "anonymous" })).toEqual({ ok: false, error: { code: "unauthenticated" } });
  });

  it("rejects non-admin accounts from admin operations", () => {
    expect(requireAdmin(account("user"))).toEqual({ ok: false, error: { code: "forbidden" } });
    expect(requireAdmin(account("admin")).ok).toBe(true);
    expect(requireAccount(account("user")).ok).toBe(true);
  });
});
