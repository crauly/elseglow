import { describe, expect, it } from "vitest";
import { afterConflict, keyForSend } from "./draft-key";

let counter = 0;
const newKey = () => `k${(counter += 1)}`;

describe("draft request key", () => {
  it("keeps the key for the first send and for a retry of the same text", () => {
    const first = keyForSend({ key: "k0", sentPayload: null }, "text", newKey);
    expect(first).toEqual({ key: "k0", sentPayload: "text" });
    expect(keyForSend(first, "text", newKey)).toEqual(first);
  });

  it("uses a new key when the text changed after an attempt", () => {
    const sent = keyForSend({ key: "k0", sentPayload: null }, "text", newKey);
    const edited = keyForSend(sent, "edited text", newKey);
    expect(edited.key).not.toBe("k0");
    expect(edited.sentPayload).toBe("edited text");
  });

  it("uses a new key after a conflict, and that key is kept for the following send", () => {
    const reset = afterConflict(newKey);
    expect(reset.sentPayload).toBeNull();
    expect(keyForSend(reset, "text", newKey).key).toBe(reset.key);
  });
});
