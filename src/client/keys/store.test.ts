import { describe, expect, it } from "vitest";
import type { KeyBackupV1 } from "./backup";
import { createIndexedDbKeyStore } from "./store";

// A tiny IndexedDB stand-in that can finish a transaction either way. The point of these tests:
// a request that succeeds is not a save; only a committed transaction is.

type Outcome = "commit" | "abort";

function fakeIndexedDb(outcome: Outcome): { factory: IDBFactory; data: Map<string, unknown> } {
  const data = new Map<string, unknown>();
  const db = {
    createObjectStore: () => undefined,
    close: () => undefined,
    transaction: () => {
      const transaction: Record<string, unknown> = {};
      const operation = (apply: () => unknown) => {
        const request: Record<string, unknown> = {};
        setTimeout(() => {
          request.result = apply();
          (request.onsuccess as (() => void) | undefined)?.();
          // The request is done; whether the transaction commits is decided afterwards.
          setTimeout(() => {
            if (outcome === "commit") {
              (transaction.oncomplete as (() => void) | undefined)?.();
            } else {
              transaction.error = new Error("QuotaExceededError");
              (transaction.onabort as (() => void) | undefined)?.();
            }
          }, 0);
        }, 0);
        return request;
      };
      transaction.objectStore = () => ({
        put: (value: unknown, key: string) => operation(() => (outcome === "commit" ? data.set(key, value) && key : key)),
        get: (key: string) => operation(() => data.get(key)),
        delete: (key: string) => operation(() => (outcome === "commit" ? data.delete(key) : false)),
      });
      return transaction;
    },
  };
  const factory = {
    open: () => {
      const request: Record<string, unknown> = {};
      setTimeout(() => {
        request.result = db;
        (request.onupgradeneeded as (() => void) | undefined)?.();
        (request.onsuccess as (() => void) | undefined)?.();
      }, 0);
      return request;
    },
  };
  return { factory: factory as unknown as IDBFactory, data };
}

const record = { format: "elseglow-key-backup" } as unknown as KeyBackupV1;

describe("IndexedDB key store", () => {
  it("reports a save only after the transaction committed, and reads it back", async () => {
    const { factory, data } = fakeIndexedDb("commit");
    const store = createIndexedDbKeyStore(factory);
    await store.save(record);
    expect(data.get("primary")).toBe(record);
    expect(await store.load()).toBe(record);
    await store.clear();
    expect(data.has("primary")).toBe(false);
  });

  it("rejects a save whose request succeeded but whose transaction aborted", async () => {
    const { factory, data } = fakeIndexedDb("abort");
    const store = createIndexedDbKeyStore(factory);
    await expect(store.save(record)).rejects.toThrow(/QuotaExceededError/);
    expect(data.size).toBe(0);
  });

  it("rejects a clear whose transaction aborted", async () => {
    const { factory } = fakeIndexedDb("abort");
    await expect(createIndexedDbKeyStore(factory).clear()).rejects.toThrow(/QuotaExceededError/);
  });
});
