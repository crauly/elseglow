import { z } from "zod";

/**
 * Where a visitor returns to after signing in from a post: the feed with that post first. Only this one
 * shape is ever accepted, so the `next` value of the account page can never become an open redirect.
 */
const READ_PREFIX = "/?read=";
const postId = z.uuid();

export function readPostPath(id: string): string {
  return `${READ_PREFIX}${id}`;
}

/** The post id of a `/?read=<uuid>` path, or null for anything else. */
export function postIdFromReadPath(value: unknown): string | null {
  if (typeof value !== "string" || !value.startsWith(READ_PREFIX)) return null;
  const parsed = postId.safeParse(value.slice(READ_PREFIX.length));
  return parsed.success ? parsed.data : null;
}

/** `next` from the query string: the same path when it is a read path, otherwise null. */
export function safeReturnPath(value: unknown): string | null {
  const id = postIdFromReadPath(value);
  return id ? readPostPath(id) : null;
}
