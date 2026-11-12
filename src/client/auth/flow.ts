import {
  challengeResponseSchema,
  errorResponseSchema,
  verifyResponseSchema,
  type VerifyResponse,
} from "@/shared/auth/api";
import { toBase64Url } from "@/shared/auth/encoding";
import type { KeyPair } from "@/shared/auth/keys";
import { signAuthMessage, type AuthPurpose } from "@/shared/auth/signing";
import { publicKeyFromSecret } from "@/shared/auth/keys";
import { decryptBackup, type BackupError } from "@/client/keys/backup";
import { err, ok, type Result } from "@/shared/result";

/** Error codes returned by the auth endpoints, plus a transport failure. */
export type AuthClientError =
  | "network_error"
  | "unauthenticated"
  | "conflict"
  | "rate_limited"
  | "validation_failed"
  | "origin_rejected"
  | "forbidden"
  | "not_found"
  | "unexpected_response";

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

export type AuthDeps = {
  fetch: typeof fetch;
  /** The origin the page runs on. It is the origin that gets signed (TD v0.3 §2). */
  origin: string;
};

export function browserAuthDeps(): AuthDeps {
  return { fetch: (input, init) => fetch(input, init), origin: location.origin };
}

async function postJson(deps: AuthDeps, path: string, body: unknown): Promise<Result<Response, AuthClientError>> {
  try {
    const response = await deps.fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      credentials: "same-origin",
    });
    return ok(response);
  } catch {
    return err("network_error");
  }
}

async function errorCode(response: Response): Promise<AuthClientError> {
  const parsed = errorResponseSchema.safeParse(await readJson(response));
  return parsed.success ? parsed.data.error : "unexpected_response";
}

/** Challenge, sign with the local key, verify. Sets the session cookie on success. */
async function authenticate(
  keys: KeyPair,
  purpose: AuthPurpose,
  deps: AuthDeps,
): Promise<Result<VerifyResponse, AuthClientError>> {
  const publicKey = toBase64Url(keys.publicKey);

  const challengeResponse = await postJson(deps, "/api/auth/challenge", { purpose, publicKey });
  if (!challengeResponse.ok) return challengeResponse;
  if (!challengeResponse.value.ok) return err(await errorCode(challengeResponse.value));
  const challengeBody = challengeResponseSchema.safeParse(await readJson(challengeResponse.value));
  if (!challengeBody.success) return err("unexpected_response");
  const challenge = challengeBody.data;

  const signature = signAuthMessage(keys.secretKey, {
    origin: deps.origin,
    purpose,
    challengeId: challenge.challengeId,
    nonce: challenge.nonce,
    expiresAtMs: challenge.expiresAtMs,
  });

  const verifyResponse = await postJson(deps, "/api/auth/verify", {
    challengeId: challenge.challengeId,
    nonce: challenge.nonce,
    publicKey,
    signature: toBase64Url(signature),
  });
  if (!verifyResponse.ok) return verifyResponse;
  if (!verifyResponse.value.ok) return err(await errorCode(verifyResponse.value));
  const verified = verifyResponseSchema.safeParse(await readJson(verifyResponse.value));
  return verified.success ? ok(verified.data) : err("unexpected_response");
}

export const registerWithKey = (keys: KeyPair, deps: AuthDeps) => authenticate(keys, "register", deps);
export const loginWithKey = (keys: KeyPair, deps: AuthDeps) => authenticate(keys, "login", deps);

export async function logout(deps: AuthDeps): Promise<Result<void, AuthClientError>> {
  const response = await postJson(deps, "/api/auth/logout", {});
  if (!response.ok) return response;
  return response.value.ok ? ok(undefined) : err(await errorCode(response.value));
}

export type RestoreError = BackupError | AuthClientError;

/**
 * New device: decrypt the backup locally, then sign in with the restored key. Only `login` is
 * ever used here, so a failed or wrong restore can never create a second account.
 */
export async function restoreAndLogin(
  backupFile: unknown,
  passphrase: string,
  deps: AuthDeps,
): Promise<Result<KeyPair, RestoreError>> {
  const restored = await decryptBackup(backupFile, passphrase);
  if (!restored.ok) return restored;
  const keys: KeyPair = { secretKey: restored.value.secretKey, publicKey: publicKeyFromSecret(restored.value.secretKey) };
  const login = await loginWithKey(keys, deps);
  return login.ok ? ok(keys) : login;
}
