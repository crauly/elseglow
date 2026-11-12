import "server-only";
import { z } from "zod";

const serverEnvSchema = z.object({
  /** Connection for the least-privilege app_runtime role. Never the migration role. */
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  /** The only origin accepted for state-changing requests, e.g. https://example.vercel.app */
  APP_ORIGIN: z.url({ protocol: /^https?$/ }).transform((value) => new URL(value).origin),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

let cached: ServerEnv | undefined;

/** Parsed on first use so that builds do not need runtime secrets. */
export function serverEnv(): ServerEnv {
  if (!cached) {
    const parsed = serverEnvSchema.safeParse(process.env);
    if (!parsed.success) {
      // Report variable names only, never values.
      const names = parsed.error.issues.map((issue) => issue.path.join(".")).join(", ");
      throw new Error(`Invalid server environment: ${names}`);
    }
    cached = parsed.data;
  }
  return cached;
}
