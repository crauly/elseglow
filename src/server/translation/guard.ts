import "server-only";

/**
 * Best-effort protection of the external translation engine, per server instance. The public
 * translation endpoint must not let one reader exhaust the engine's free quota, which moderation
 * shares. Two limits:
 * - a failed translation is not retried for the same post, revision, target and engine for a while
 *   (negative cache), so a failing or exhausted engine is not called on every request;
 * - at most `perMinute` engine calls start per instance and minute; beyond that the original is
 *   shown, exactly as on any other failure.
 * In-memory: serverless instances do not share it. The engine's own quota (HTTP 429, no billing)
 * stays the hard limit.
 */
export type TranslationGuard = {
  /** Whether an engine call may start now for this key (and records it when it may). */
  allow(key: string): boolean;
  /** Records a failed call for this key. */
  failed(key: string): void;
};

export function createTranslationGuard(options: { perMinute: number; failureTtlMs: number; now?: () => number }): TranslationGuard {
  const now = options.now ?? Date.now;
  const failures = new Map<string, number>();
  let windowStart = now();
  let callsInWindow = 0;
  return {
    allow(key) {
      const time = now();
      const until = failures.get(key);
      if (until !== undefined) {
        if (until > time) return false;
        failures.delete(key);
      }
      if (time - windowStart >= 60_000) {
        windowStart = time;
        callsInWindow = 0;
      }
      if (callsInWindow >= options.perMinute) return false;
      callsInWindow += 1;
      return true;
    },
    failed(key) {
      const time = now();
      // Bounded: drop expired entries before adding, and cap the map size.
      for (const [entry, until] of failures) if (until <= time) failures.delete(entry);
      if (failures.size >= 10_000) failures.delete(failures.keys().next().value as string);
      failures.set(key, time + options.failureTtlMs);
    },
  };
}

/** Guard for the configured engine: 20 calls per instance and minute, failures not retried for 10 minutes. */
export const defaultTranslationGuard = createTranslationGuard({ perMinute: 20, failureTtlMs: 10 * 60_000 });
