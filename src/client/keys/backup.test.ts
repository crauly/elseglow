import { describe, expect, it } from "vitest";
import { toBase64Url } from "@/shared/auth/encoding";
import { generateKeyPair } from "@/shared/auth/keys";
import {
  checkPassphraseStrength,
  decryptBackup,
  encryptSecretKey,
  PBKDF2_DEFAULT_ITERATIONS,
  PBKDF2_MAX_ITERATIONS,
  type KeyBackupV1,
} from "./backup";
import { createMemoryKeyStore } from "./store";

const PASSPHRASE = "correct horse battery staple";
const { secretKey, publicKey } = generateKeyPair();

async function backup(): Promise<KeyBackupV1> {
  const result = await encryptSecretKey(secretKey, PASSPHRASE);
  if (!result.ok) throw new Error(result.error);
  return result.value;
}

const clone = (value: KeyBackupV1): KeyBackupV1 => structuredClone(value);

describe("passphrase policy", () => {
  it.each(["short", "aaaaaaaaaaaaaaaa", "abab abab ab"])("rejects %j", (value) => {
    expect(checkPassphraseStrength(value)).toEqual({ ok: false, error: "weak_passphrase" });
  });
  it("accepts a long phrase, including Japanese", () => {
    expect(checkPassphraseStrength(PASSPHRASE).ok).toBe(true);
    expect(checkPassphraseStrength("ひとあかりをみつけた朝のこと").ok).toBe(true);
  });
  it("refuses to encrypt with a weak passphrase", async () => {
    expect(await encryptSecretKey(secretKey, "short")).toEqual({ ok: false, error: "weak_passphrase" });
  });
});

describe("backup format v1", () => {
  it("round-trips and contains no plaintext key", async () => {
    const file = await backup();
    expect(file).toMatchObject({
      format: "elseglow-key-backup",
      version: 1,
      curve: "secp256k1",
      kdf: { name: "PBKDF2-HMAC-SHA-256", iterations: PBKDF2_DEFAULT_ITERATIONS },
      cipher: { name: "AES-256-GCM" },
    });
    const text = JSON.stringify(file);
    expect(text).not.toContain(toBase64Url(secretKey));
    expect(text).not.toContain(Buffer.from(secretKey).toString("hex"));

    const restored = await decryptBackup(JSON.parse(text), PASSPHRASE);
    expect(restored.ok && restored.value.secretKey).toEqual(secretKey);
    expect(restored.ok && restored.value.publicKey).toEqual(publicKey);
  });

  it("uses a new salt and IV every time", async () => {
    const [a, b] = [await backup(), await backup()];
    expect(a.kdf.salt).not.toBe(b.kdf.salt);
    expect(a.cipher.iv).not.toBe(b.cipher.iv);
    expect(a.ciphertext).not.toBe(b.ciphertext);
  });

  it("does not restore with another passphrase", async () => {
    expect(await decryptBackup(await backup(), "another passphrase!")).toEqual({
      ok: false,
      error: "decryption_failed",
    });
  });

  it("normalizes the passphrase (NFKC)", async () => {
    const result = await encryptSecretKey(secretKey, "ﾋﾄｱｶﾘ passphrase");
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect((await decryptBackup(result.value, "ヒトアカリ passphrase")).ok).toBe(true);
    }
  });

  it("detects tampering with any bound field or the ciphertext", async () => {
    const file = await backup();
    const flip = (text: string) => (text.startsWith("A") ? `B${text.slice(1)}` : `A${text.slice(1)}`);
    const tampered: [string, KeyBackupV1][] = [
      ["ciphertext", { ...clone(file), ciphertext: flip(file.ciphertext) }],
      ["iv", { ...clone(file), cipher: { ...file.cipher, iv: flip(file.cipher.iv) } }],
      ["salt", { ...clone(file), kdf: { ...file.kdf, salt: flip(file.kdf.salt) } }],
      ["iterations", { ...clone(file), kdf: { ...file.kdf, iterations: file.kdf.iterations + 1 } }],
    ];
    for (const [label, input] of tampered) {
      const result = await decryptBackup(input, PASSPHRASE);
      expect(result, label).toEqual({ ok: false, error: "decryption_failed" });
    }
  });

  it("rejects a fingerprint that does not belong to the decrypted key", async () => {
    const file = await backup();
    const other = await encryptSecretKey(generateKeyPair().secretKey, PASSPHRASE);
    if (!other.ok) throw new Error(other.error);
    // The fingerprint is part of the AAD, so swapping it is also caught as tampering.
    const swapped = { ...clone(file), publicKeyFingerprint: other.value.publicKeyFingerprint };
    expect((await decryptBackup(swapped, PASSPHRASE)).ok).toBe(false);
  });

  it("checks the iteration range before deriving anything", async () => {
    const file = await backup();
    for (const iterations of [1, 599_999, PBKDF2_MAX_ITERATIONS + 1, 2 ** 31]) {
      const started = Date.now();
      const result = await decryptBackup({ ...clone(file), kdf: { ...file.kdf, iterations } }, PASSPHRASE);
      expect(result).toEqual({ ok: false, error: "iterations_out_of_range" });
      expect(Date.now() - started).toBeLessThan(200);
    }
    expect(await encryptSecretKey(secretKey, PASSPHRASE, { iterations: 1 })).toEqual({
      ok: false,
      error: "invalid_format",
    });
  });

  it.each([
    ["not an object", "text"],
    ["unknown field", { extra: 1 }],
    ["wrong version", { version: 2 }],
    ["wrong curve", { curve: "p256" }],
    ["wrong kdf", { kdf: { name: "scrypt", iterations: 600_000, salt: "AAAAAAAAAAAAAAAAAAAAAA" } }],
  ])("rejects a malformed file: %s", async (_label, change) => {
    const file = await backup();
    const input = typeof change === "string" ? change : { ...file, ...change };
    expect(await decryptBackup(input, PASSPHRASE)).toEqual({ ok: false, error: "invalid_format" });
  });

  it("rejects short salts, wrong IV and ciphertext lengths", async () => {
    const file = await backup();
    const cases: KeyBackupV1[] = [
      { ...clone(file), kdf: { ...file.kdf, salt: toBase64Url(new Uint8Array(8)) } },
      { ...clone(file), cipher: { ...file.cipher, iv: toBase64Url(new Uint8Array(16)) } },
      { ...clone(file), ciphertext: toBase64Url(new Uint8Array(47)) },
    ];
    for (const input of cases) {
      expect(await decryptBackup(input, PASSPHRASE)).toEqual({ ok: false, error: "invalid_format" });
    }
  });
});

describe("local key store", () => {
  it("keeps only the encrypted record", async () => {
    const store = createMemoryKeyStore();
    expect(await store.load()).toBeNull();
    const file = await backup();
    await store.save(file);
    const stored = JSON.stringify(await store.load());
    expect(stored).not.toContain(toBase64Url(secretKey));
    const restored = await decryptBackup(await store.load(), PASSPHRASE);
    expect(restored.ok && restored.value.publicKey).toEqual(publicKey);
    await store.clear();
    expect(await store.load()).toBeNull();
  });
});
