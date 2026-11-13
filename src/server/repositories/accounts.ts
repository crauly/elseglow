import "server-only";
import type { ISql } from "postgres";
import type { AccountId } from "@/server/domain/accounts";

/** Creates the account for a public key. Undefined when the key is already registered. */
export async function insertAccount(sql: ISql, publicKey: Uint8Array): Promise<AccountId | undefined> {
  const [row] = await sql<[{ id: AccountId }?]>`
    insert into app_private.accounts (public_key) values (${publicKey})
    on conflict (public_key) do nothing
    returning id
  `;
  return row?.id;
}

export async function findAccountIdByPublicKey(sql: ISql, publicKey: Uint8Array): Promise<AccountId | undefined> {
  const [row] = await sql<[{ id: AccountId }?]>`
    select id from app_private.accounts where public_key = ${publicKey}
  `;
  return row?.id;
}

/** The account's own public key, for the owner's account screen only. */
export async function publicKeyOf(sql: ISql, accountId: AccountId): Promise<Uint8Array | undefined> {
  const [row] = await sql<[{ publicKey: Uint8Array }?]>`
    select public_key as "publicKey" from app_private.accounts where id = ${accountId}
  `;
  return row?.publicKey;
}
