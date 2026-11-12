import type { KeyBackupV1 } from "./backup";

/**
 * Local persistence for the key. It holds only the encrypted backup record (never the
 * plaintext key), so reading the browser storage gives an attacker nothing without the
 * passphrase. Not LocalStorage, not cookies (TD v0.3 §3).
 */
export interface EncryptedKeyStore {
  save(record: KeyBackupV1): Promise<void>;
  load(): Promise<unknown>;
  clear(): Promise<void>;
}

const DB_NAME = "elseglow-keys";
const STORE = "keys";
const RECORD_KEY = "primary";

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function openDatabase(factory: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const open = factory.open(DB_NAME, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(STORE);
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
}

export function createIndexedDbKeyStore(factory: IDBFactory = indexedDB): EncryptedKeyStore {
  async function withStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    const db = await openDatabase(factory);
    try {
      return await request(run(db.transaction(STORE, mode).objectStore(STORE)));
    } finally {
      db.close();
    }
  }
  return {
    save: async (record) => {
      await withStore("readwrite", (store) => store.put(record, RECORD_KEY));
    },
    load: async () => (await withStore("readonly", (store) => store.get(RECORD_KEY))) ?? null,
    clear: async () => {
      await withStore("readwrite", (store) => store.delete(RECORD_KEY));
    },
  };
}

/** In-memory store for tests and for environments without IndexedDB. */
export function createMemoryKeyStore(): EncryptedKeyStore {
  let record: unknown = null;
  return {
    save: async (value) => {
      record = structuredClone(value);
    },
    load: async () => structuredClone(record),
    clear: async () => {
      record = null;
    },
  };
}
