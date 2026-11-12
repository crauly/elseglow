import "server-only";
import { z } from "zod";

const serverEnvSchema = z.object({
  /** Connection for the least-privilege app_runtime role. Never the migration role. */
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  /**
   * The only origin accepted for state-changing requests, e.g. https://example.vercel.app.
   * HTTPS is required (TD v0.3 §4); plain http is allowed only for localhost development.
   */
  APP_ORIGIN: z
    .url({ protocol: /^https?$/ })
    .transform((value) => new URL(value))
    .refine((url) => url.protocol === "https:" || url.hostname === "localhost", {
      message: "APP_ORIGIN must use https outside localhost",
    })
    .transform((url) => url.origin),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

/** Validates the environment. Errors name the variables only, never their values. */
export function parseServerEnv(source: Record<string, string | undefined>): ServerEnv {
  const parsed = serverEnvSchema.safeParse(source);
  if (!parsed.success) {
    const names = [...new Set(parsed.error.issues.map((issue) => issue.path.join(".")))].join(", ");
    throw new Error(`Invalid server environment: ${names}`);
  }
  return parsed.data;
}

let cached: ServerEnv | undefined;

/** Parsed on first use so that builds do not need runtime secrets. */
export function serverEnv(): ServerEnv {
  cached ??= parseServerEnv(process.env);
  return cached;
}
