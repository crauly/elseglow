/**
 * Request-key rule for a draft (AC08, TD v0.5 §2). A key identifies one intended post:
 * - resending the same text keeps the key, so a lost response cannot create a second post;
 * - sending a changed text after an attempt uses a new key, because the server refuses a known
 *   key with another text;
 * - after the server answered 409, the next send uses a new key.
 */
export type DraftKeyState = { key: string; sentPayload: string | null };

export function keyForSend(state: DraftKeyState, payload: string, newKey: () => string): DraftKeyState {
  if (state.sentPayload !== null && state.sentPayload !== payload) {
    return { key: newKey(), sentPayload: payload };
  }
  return { key: state.key, sentPayload: payload };
}

export function afterConflict(newKey: () => string): DraftKeyState {
  return { key: newKey(), sentPayload: null };
}
