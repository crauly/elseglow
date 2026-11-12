import { secp256k1 } from "@noble/curves/secp256k1.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { fromBase64Url } from "./encoding";

/** 33-byte compressed secp256k1 public key (TD v0.3 §1). */
export const PUBLIC_KEY_BYTES = 33;
export const SECRET_KEY_BYTES = 32;

export type KeyPair = { secretKey: Uint8Array; publicKey: Uint8Array };

/** Fresh key pair from the platform CSPRNG. The secret key never leaves the browser. */
export function generateKeyPair(): KeyPair {
  const secretKey = secp256k1.utils.randomSecretKey();
  return { secretKey, publicKey: secp256k1.getPublicKey(secretKey, true) };
}

export function publicKeyFromSecret(secretKey: Uint8Array): Uint8Array {
  return secp256k1.getPublicKey(secretKey, true);
}

/** True only for a 33-byte compressed encoding of a point on the curve. */
export function isValidPublicKey(bytes: Uint8Array): boolean {
  return bytes.length === PUBLIC_KEY_BYTES && secp256k1.utils.isValidPublicKey(bytes, true);
}

export function isValidSecretKey(bytes: Uint8Array): boolean {
  return bytes.length === SECRET_KEY_BYTES && secp256k1.utils.isValidSecretKey(bytes);
}

/** SHA-256 of the compressed public key; used to bind challenges and to check backups. */
export function publicKeyFingerprint(publicKey: Uint8Array): Uint8Array {
  return sha256(publicKey);
}

/** Decodes base64url text into a valid compressed public key, or null. */
export function decodePublicKey(text: string): Uint8Array | null {
  const bytes = fromBase64Url(text);
  return bytes && isValidPublicKey(bytes) ? bytes : null;
}
