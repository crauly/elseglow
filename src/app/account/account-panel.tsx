"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import {
  browserAuthDeps,
  loginWithKey,
  logout,
  registerWithKey,
  restoreAndLogin,
  type AuthClientError,
  type RestoreError,
} from "@/client/auth/flow";
import { decryptBackup, encryptSecretKey, type KeyBackupV1 } from "@/client/keys/backup";
import { createIndexedDbKeyStore } from "@/client/keys/store";
import { generateKeyPair, publicKeyFromSecret } from "@/shared/auth/keys";
import type { MESSAGES } from "@/shared/i18n/messages";

type Messages = (typeof MESSAGES)["ja"];
type MessageKey = keyof Messages;

/** One message per failure; texts address the situation, never the person (AC13). */
function errorKey(error: RestoreError | AuthClientError | "mismatch", purpose: "register" | "login"): MessageKey {
  switch (error) {
    case "mismatch":
      return "accountErrorMismatch";
    case "weak_passphrase":
      return "accountErrorWeak";
    case "decryption_failed":
    case "fingerprint_mismatch":
      return "accountErrorPassphrase";
    case "invalid_format":
    case "iterations_out_of_range":
      return "accountErrorFile";
    case "conflict":
      return purpose === "register" ? "accountErrorRegistered" : "accountErrorNetwork";
    case "unauthenticated":
    case "not_found":
      return purpose === "login" ? "accountErrorUnknownKey" : "accountErrorNetwork";
    case "rate_limited":
      return "accountErrorRateLimited";
    default:
      return "accountErrorNetwork";
  }
}

function downloadBackup(record: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(record, null, 2)], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "elseglow-key-backup.json";
  link.click();
  URL.revokeObjectURL(url);
}

const field = "rounded-lg border border-stone-300 bg-white p-2 text-base";
const primary = "rounded-full bg-emerald-700 px-5 py-2 text-sm font-medium text-white disabled:opacity-50";
const secondary = "rounded-full border border-stone-400 px-5 py-2 text-sm text-stone-800 disabled:opacity-50";
const panel = "flex flex-col gap-3 rounded-2xl bg-white/90 p-4 text-sm";

/**
 * Account screens on top of the step B client flow (TD v0.3). The private key and the passphrase
 * never leave the browser; only the encrypted record is kept in IndexedDB. A restore only ever
 * signs in, so a wrong backup can never create a second account.
 */
export function AccountPanel({
  signedIn,
  sessionFingerprint,
  messages,
}: {
  signedIn: boolean;
  /** Fingerprint of the signed-in account's key, so another account's backup is never offered. */
  sessionFingerprint: string | null;
  messages: Messages;
}) {
  const router = useRouter();
  const [local, setLocal] = useState<KeyBackupV1 | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);

  useEffect(() => {
    createIndexedDbKeyStore()
      .load()
      .then((record) => setLocal((record as KeyBackupV1 | null) ?? null))
      .catch(() => setLocal(null));
  }, []);

  async function run(task: () => Promise<MessageKey | null>) {
    setBusy(true);
    setError(null);
    try {
      const failure = await task();
      if (failure) setError(failure);
      else router.refresh();
    } catch {
      setError("accountErrorNetwork");
    } finally {
      setBusy(false);
    }
  }

  const status = (
    <>
      {busy ? (
        <p role="status" className="text-sm text-stone-600">
          {messages.accountWorking}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-rose-700">
          {messages[error]}
        </p>
      ) : null}
    </>
  );

  if (signedIn) {
    return (
      <div className="flex flex-col gap-6">
        <p className="text-center text-sm text-stone-700">{messages.accountSignedIn}</p>
        <section aria-labelledby="backup-title" className={panel}>
          <h2 id="backup-title" className="font-medium">
            {messages.accountBackupTitle}
          </h2>
          <p className="text-stone-700">{messages.accountBackupHint}</p>
          {local && local.publicKeyFingerprint === sessionFingerprint ? (
            <button type="button" className={`${primary} self-start`} onClick={() => downloadBackup(local)}>
              {messages.accountDownload}
            </button>
          ) : local !== undefined ? (
            <p className="text-stone-600">{messages.accountNoLocalKey}</p>
          ) : null}
        </section>
        <button
          type="button"
          className={`${secondary} self-center`}
          disabled={busy}
          onClick={() => run(async () => ((await logout(browserAuthDeps())).ok ? null : "accountErrorNetwork"))}
        >
          {messages.accountSignOut}
        </button>
        {status}
      </div>
    );
  }

  const signIn = (passphrase: string) =>
    run(async () => {
      if (!local) return "accountErrorNetwork";
      const key = await decryptBackup(local, passphrase);
      if (!key.ok) return errorKey(key.error, "login");
      const login = await loginWithKey({ secretKey: key.value.secretKey, publicKey: publicKeyFromSecret(key.value.secretKey) }, browserAuthDeps());
      return login.ok ? null : errorKey(login.error, "login");
    });
  const create = (passphrase: string, confirmation: string) =>
    run(async () => {
      if (passphrase !== confirmation) return errorKey("mismatch", "register");
      const keys = generateKeyPair();
      const record = await encryptSecretKey(keys.secretKey, passphrase);
      if (!record.ok) return errorKey(record.error, "register");
      const registered = await registerWithKey(keys, browserAuthDeps());
      if (!registered.ok) return errorKey(registered.error, "register");
      // The backup comes first: the account exists now, and the file is what restores it.
      // The local copy is kept only after the account exists, so a failed registration
      // leaves no stray key.
      downloadBackup(record.value);
      // The signed-in account's backup is the one offered from now on, even if this
      // device cannot keep it, so "save the backup" never hands out another account's key.
      setLocal(record.value);
      try {
        await createIndexedDbKeyStore().save(record.value);
      } catch {
        router.refresh();
        return "accountErrorLocalSave";
      }
      return null;
    });
  const restore = (file: File, passphrase: string, replaceConfirmed: boolean) =>
    run(async () => {
      let parsed: unknown;
      try {
        parsed = JSON.parse(await file.text());
      } catch {
        return "accountErrorFile";
      }
      const otherAccount =
        local && typeof parsed === "object" && parsed !== null && "publicKeyFingerprint" in parsed && parsed.publicKeyFingerprint !== local.publicKeyFingerprint;
      if (otherAccount && !replaceConfirmed) return "accountErrorReplaceUnconfirmed";
      const restored = await restoreAndLogin(parsed, passphrase, browserAuthDeps());
      if (!restored.ok) return errorKey(restored.error, "login");
      // The file decrypted and matched an account: keep it as this device's local copy.
      setLocal(parsed as KeyBackupV1);
      try {
        await createIndexedDbKeyStore().save(parsed as KeyBackupV1);
      } catch {
        router.refresh();
        return "accountErrorRestoreLocalSave";
      }
      return null;
    });
  const replacesLocalKey = Boolean(local);
  // A key kept on this device means a normal sign-in comes first. Without one, a first-time visitor
  // starts below, and a returning visitor is pointed to the restore form. The replace protection of
  // the create and restore forms is unchanged.
  return (
    <div className="flex flex-col gap-6">
      <p className="text-sm text-stone-700">{messages.accountIntro}</p>
      {local === undefined ? null : (
        <>
          {local ? <SignInForm messages={messages} busy={busy} onSubmit={signIn} /> : <NoKeyNotice messages={messages} />}
          {local ? <RestoreForm messages={messages} busy={busy} replacesLocalKey={replacesLocalKey} onSubmit={restore} /> : null}
          <CreateForm messages={messages} busy={busy} replacesLocalKey={replacesLocalKey} onSubmit={create} />
          {local ? null : <RestoreForm messages={messages} busy={busy} replacesLocalKey={replacesLocalKey} onSubmit={restore} />}
        </>
      )}
      {status}
    </div>
  );
}

/** No key on this device: the way back into an existing account is stated before anything else. */
function NoKeyNotice({ messages }: { messages: Messages }) {
  return (
    <section aria-labelledby="nokey-title" className={panel}>
      <h2 id="nokey-title" className="font-medium">
        {messages.accountNoKeyTitle}
      </h2>
      <p className="text-stone-700">{messages.accountNoKeyHint}</p>
      <a href="#restore-title" className={`${secondary} self-start text-center`}>
        {messages.accountNoKeyAction}
      </a>
    </section>
  );
}

function PassphraseField({ id, label, value, onChange, autoComplete }: { id: string; label: string; value: string; onChange: (value: string) => void; autoComplete: string }) {
  return (
    <label htmlFor={id} className="flex flex-col gap-1">
      <span className="text-xs text-stone-600">{label}</span>
      <input id={id} type="password" required autoComplete={autoComplete} value={value} onChange={(event) => onChange(event.target.value)} className={field} />
    </label>
  );
}

/** Replacing this device's only key copy is never silent: the reader confirms it explicitly. */
function ReplaceConfirmation({ id, messages, checked, onChange }: { id: string; messages: Messages; checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <div className="flex flex-col gap-1 rounded-lg bg-amber-50 p-3 text-xs text-stone-800">
      <p>{messages.accountReplaceWarning}</p>
      <label htmlFor={id} className="flex items-center gap-2">
        <input id={id} type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
        {messages.accountReplaceConfirm}
      </label>
    </div>
  );
}

function SignInForm({ messages, busy, onSubmit }: { messages: Messages; busy: boolean; onSubmit: (passphrase: string) => void }) {
  const [passphrase, setPassphrase] = useState("");
  return (
    <form
      aria-labelledby="signin-title"
      className={panel}
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        onSubmit(passphrase);
      }}
    >
      <h2 id="signin-title" className="font-medium">
        {messages.accountSignInTitle}
      </h2>
      <p className="text-xs text-stone-600">{messages.accountSignInHint}</p>
      <PassphraseField id="signin-passphrase" label={messages.accountPassphrase} value={passphrase} onChange={setPassphrase} autoComplete="current-password" />
      <button type="submit" className={`${primary} self-start`} disabled={busy}>
        {messages.accountSignIn}
      </button>
    </form>
  );
}

function CreateForm({
  messages,
  busy,
  replacesLocalKey,
  onSubmit,
}: {
  messages: Messages;
  busy: boolean;
  replacesLocalKey: boolean;
  onSubmit: (passphrase: string, confirmation: string) => void;
}) {
  const [passphrase, setPassphrase] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [replace, setReplace] = useState(false);
  return (
    <form
      aria-labelledby="create-title"
      className={panel}
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        onSubmit(passphrase, confirmation);
      }}
    >
      <h2 id="create-title" className="font-medium">
        {messages.accountCreateTitle}
      </h2>
      <p className="text-xs text-stone-600">{messages.accountCreateHint}</p>
      <PassphraseField id="create-passphrase" label={messages.accountPassphrase} value={passphrase} onChange={setPassphrase} autoComplete="new-password" />
      <PassphraseField id="create-confirmation" label={messages.accountPassphraseConfirm} value={confirmation} onChange={setConfirmation} autoComplete="new-password" />
      <p className="text-xs text-stone-600">{messages.accountBackupHint}</p>
      {replacesLocalKey ? <ReplaceConfirmation id="create-replace" messages={messages} checked={replace} onChange={setReplace} /> : null}
      <button type="submit" className={`${primary} self-start`} disabled={busy || (replacesLocalKey && !replace)}>
        {messages.accountCreate}
      </button>
    </form>
  );
}

function RestoreForm({
  messages,
  busy,
  replacesLocalKey,
  onSubmit,
}: {
  messages: Messages;
  busy: boolean;
  replacesLocalKey: boolean;
  onSubmit: (file: File, passphrase: string, replaceConfirmed: boolean) => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [passphrase, setPassphrase] = useState("");
  const [replace, setReplace] = useState(false);
  return (
    <form
      aria-labelledby="restore-title"
      className={panel}
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        if (file) onSubmit(file, passphrase, replace);
      }}
    >
      <h2 id="restore-title" className="font-medium">
        {messages.accountRestoreTitle}
      </h2>
      <p className="text-xs text-stone-600">{messages.accountRestoreHint}</p>
      <label htmlFor="restore-file" className="flex flex-col gap-1">
        <span className="text-xs text-stone-600">{messages.accountBackupFile}</span>
        <span className="text-xs text-stone-500">{messages.accountBackupFileHint}</span>
        <input id="restore-file" type="file" accept="application/json,.json" required onChange={(event) => setFile(event.target.files?.[0] ?? null)} className="text-sm" />
      </label>
      <p className="text-xs text-stone-600">{messages.accountRestorePassphraseHint}</p>
      <PassphraseField id="restore-passphrase" label={messages.accountPassphrase} value={passphrase} onChange={setPassphrase} autoComplete="current-password" />
      {replacesLocalKey ? <ReplaceConfirmation id="restore-replace" messages={messages} checked={replace} onChange={setReplace} /> : null}
      <button type="submit" className={`${secondary} self-start`} disabled={busy || !file}>
        {messages.accountRestore}
      </button>
    </form>
  );
}
