import { z } from "zod";
import { bytesEqual, fromBase64Url, toBase64Url } from "@/shared/auth/encoding";
import {
  isValidSecretKey,
  publicKeyFingerprint,
  publicKeyFromSecret,
  SECRET_KEY_BYTES,
} from "@/shared/auth/keys";
import { err, ok, type Result } from "@/shared/result";

/**
 * Encrypted key backup, format v1 (TD v0.3 §3, TD v0.6 D).
 * PBKDF2-HMAC-SHA-256 derives an AES-256-GCM key; every field except the ciphertext is bound
 * to the ciphertext as AAD, so changing any of them makes decryption fail. The file holds no
 * plaintext key and no personal data. Runs in the browser; the passphrase never leaves it.
 */

export const BACKUP_FORMAT = "elseglow-key-backup";
export const BACKUP_VERSION = 1;
const KDF_NAME = "PBKDF2-HMAC-SHA-256";
const CIPHER_NAME = "AES-256-GCM";

/**
 * Iteration policy for v1. The default follows OWASP's guidance for PBKDF2-HMAC-SHA-256.
 * The bounds keep a hostile file from freezing the browser (TD v0.6 D). Timing on real
 * devices has not been measured yet.
 */
export const PBKDF2_DEFAULT_ITERATIONS = 600_000;
export const PBKDF2_MIN_ITERATIONS = 600_000;
export const PBKDF2_MAX_ITERATIONS = 2_000_000;
const SALT_BYTES = 16;
const IV_BYTES = 12;
const FINGERPRINT_BYTES = 32;
const TAG_BYTES = 16;

const backupSchema = z.strictObject({
  format: z.literal(BACKUP_FORMAT),
  version: z.literal(BACKUP_VERSION),
  curve: z.literal("secp256k1"),
  kdf: z.strictObject({
    name: z.literal(KDF_NAME),
    iterations: z.number().int(),
    salt: z.string().max(64),
  }),
  cipher: z.strictObject({ name: z.literal(CIPHER_NAME), iv: z.string().max(32) }),
  ciphertext: z.string().max(256),
  publicKeyFingerprint: z.string().max(64),
});

export type KeyBackupV1 = z.infer<typeof backupSchema>;

export type BackupError =
  | "weak_passphrase"
  | "invalid_format"
  | "iterations_out_of_range"
  | "decryption_failed"
  | "fingerprint_mismatch";

const encoder = new TextEncoder();

/** NFKC so that the same passphrase typed through different input methods derives the same key. */
function passphraseBytes(passphrase: string): Uint8Array {
  return encoder.encode(passphrase.normalize("NFKC"));
}

/** Minimal policy at creation time: at least 12 characters and not a single repeated one. */
export function checkPassphraseStrength(passphrase: string): Result<void, "weak_passphrase"> {
  const characters = [...passphrase.normalize("NFKC")];
  return characters.length >= 12 && new Set(characters).size >= 4 ? ok(undefined) : err("weak_passphrase");
}

/** Everything except the ciphertext, in a fixed order, as the GCM additional authenticated data. */
function additionalData(backup: Omit<KeyBackupV1, "ciphertext">): Uint8Array {
  return encoder.encode(
    JSON.stringify([
      backup.format,
      backup.version,
      backup.curve,
      backup.kdf.name,
      backup.kdf.iterations,
      backup.kdf.salt,
      backup.cipher.name,
      backup.cipher.iv,
      backup.publicKeyFingerprint,
    ]),
  );
}

async function deriveKey(passphrase: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey("raw", passphraseBytes(passphrase) as BufferSource, "PBKDF2", false, [
    "deriveKey",
  ]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export type EncryptOptions = { iterations?: number };

/** Encrypts the secret key with the passphrase. A new random salt and IV are used every time. */
export async function encryptSecretKey(
  secretKey: Uint8Array,
  passphrase: string,
  options: EncryptOptions = {},
): Promise<Result<KeyBackupV1, BackupError>> {
  const strength = checkPassphraseStrength(passphrase);
  if (!strength.ok) {
    return strength;
  }
  const iterations = options.iterations ?? PBKDF2_DEFAULT_ITERATIONS;
  if (!isValidSecretKey(secretKey) || iterations < PBKDF2_MIN_ITERATIONS || iterations > PBKDF2_MAX_ITERATIONS) {
    return err("invalid_format");
  }
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const header = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    curve: "secp256k1",
    kdf: { name: KDF_NAME, iterations, salt: toBase64Url(salt) },
    cipher: { name: CIPHER_NAME, iv: toBase64Url(iv) },
    publicKeyFingerprint: toBase64Url(publicKeyFingerprint(publicKeyFromSecret(secretKey))),
  } as const;
  const key = await deriveKey(passphrase, salt, iterations);
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: iv as BufferSource, additionalData: additionalData({ ...header }) as BufferSource },
    key,
    secretKey as BufferSource,
  );
  return ok({ ...header, ciphertext: toBase64Url(new Uint8Array(encrypted)) });
}

export type RestoredKey = { secretKey: Uint8Array; publicKey: Uint8Array };

/**
 * Restores the key. The iteration count is checked before any derivation. After decryption the
 * public key is recomputed and must match the stored fingerprint. On any failure nothing is
 * returned, so the caller cannot register or log in with a half-restored key.
 */
export async function decryptBackup(input: unknown, passphrase: string): Promise<Result<RestoredKey, BackupError>> {
  const parsed = backupSchema.safeParse(input);
  if (!parsed.success) {
    return err("invalid_format");
  }
  const backup = parsed.data;
  if (backup.kdf.iterations < PBKDF2_MIN_ITERATIONS || backup.kdf.iterations > PBKDF2_MAX_ITERATIONS) {
    return err("iterations_out_of_range");
  }
  const salt = fromBase64Url(backup.kdf.salt);
  const iv = fromBase64Url(backup.cipher.iv);
  const ciphertext = fromBase64Url(backup.ciphertext);
  const fingerprint = fromBase64Url(backup.publicKeyFingerprint);
  if (
    !salt || salt.length < SALT_BYTES || !iv || iv.length !== IV_BYTES ||
    !ciphertext || ciphertext.length !== SECRET_KEY_BYTES + TAG_BYTES ||
    !fingerprint || fingerprint.length !== FINGERPRINT_BYTES
  ) {
    return err("invalid_format");
  }

  let secretKey: Uint8Array;
  try {
    const key = await deriveKey(passphrase, salt, backup.kdf.iterations);
    const { ciphertext: _omitted, ...header } = backup;
    secretKey = new Uint8Array(
      await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: iv as BufferSource, additionalData: additionalData(header) as BufferSource },
        key,
        ciphertext as BufferSource,
      ),
    );
  } catch {
    return err("decryption_failed");
  }
  if (!isValidSecretKey(secretKey)) {
    return err("decryption_failed");
  }
  const publicKey = publicKeyFromSecret(secretKey);
  return bytesEqual(publicKeyFingerprint(publicKey), fingerprint)
    ? ok({ secretKey, publicKey })
    : err("fingerprint_mismatch");
}
