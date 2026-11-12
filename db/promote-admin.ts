// Operator-only: promotes the account that holds one exact public key to admin (TD v0.6 B).
// There is no API, screen or automatic path for this. The key is the one the operator
// registered through the normal sign-up. The change is rolled back unless exactly one account
// matches. Run it with `npm run db:promote-admin -- <public key, base64url>` (db/promote-admin-cli.ts).
import type { Sql } from "postgres";
import { decodePublicKey } from "../src/shared/auth/keys";

export class PromotionError extends Error {}

/** Returns the id of the promoted account. */
export async function promoteAdmin(sql: Sql, publicKeyText: string): Promise<string> {
  const publicKey = decodePublicKey(publicKeyText);
  if (!publicKey) {
    throw new PromotionError("The argument is not a valid compressed secp256k1 public key (base64url).");
  }
  return sql.begin(async (tx) => {
    const rows = await tx<{ id: string }[]>`
      update app_private.accounts set role = 'admin' where public_key = ${publicKey} returning id
    `;
    const [row] = rows;
    if (rows.length !== 1 || !row) {
      // Throwing rolls the transaction back.
      throw new PromotionError(`Expected exactly one account for this key, found ${rows.length}. Nothing changed.`);
    }
    return row.id;
  });
}
