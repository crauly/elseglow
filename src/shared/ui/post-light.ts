import type { PostStatus } from "@/shared/posts/api";

/**
 * Whether the "post delivered" light plays for a post the server just accepted (a successful
 * create or revise response). It shows that the words were received, not that they are public:
 * the status text next to it says reviewing, held or published. A rejection is received too, but
 * it is not a moment to celebrate, so it gets no light.
 */
export function postLightFor(status: PostStatus): boolean {
  return status === "reviewing" || status === "held" || status === "published";
}
