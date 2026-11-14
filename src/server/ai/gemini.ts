import "server-only";
import { z } from "zod";

/**
 * Minimal Gemini API client for the two text tasks Elseglow needs (moderation, translation), over
 * the Interactions API (https://aistudio.google.com/docs/text-generation). One request, no SDK, no
 * automatic retry: a failure is reported to the caller, which already fails safe (the post stays
 * `reviewing`; the original is shown instead of a translation).
 *
 * Cost and data (Human Gate, user decision 2026-11-14): Gemini 3.1 Flash-Lite on the free quota.
 * The free quota is an "Unpaid Service": Google may use the input and output to improve its
 * products and human reviewers may read them, so it is for test and demo posts without personal
 * or confidential data only. Exceeding the free quota returns HTTP 429; nothing here switches to a
 * paid tier, and a paid tier exists only if the operator attaches a billing account to the key's
 * Cloud project.
 */

export const GEMINI_ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/interactions";
/** The Interactions API revision these requests are written against. */
export const GEMINI_API_REVISION = "2026-05-20";
export const DEFAULT_GEMINI_MODEL = "gemini-3.1-flash-lite";

export type GeminiConfig = { apiKey: string; model: string; fetch?: typeof fetch };

export type GeminiRequest = {
  /** Fixed instructions of the task (policy, translation rules); never user data. */
  system: string;
  /** The user content: the post text and its languages only. */
  input: string;
  /** JSON Schema the answer must follow (structured output). */
  schema: Record<string, unknown>;
  maxOutputTokens: number;
};

/** Error without the key, the input or the answer: callers may log `status` and `code` only. */
export class GeminiError extends Error {
  constructor(
    readonly code: "http_error" | "quota_exceeded" | "invalid_response" | "not_completed",
    readonly status: number | null,
  ) {
    super(`gemini ${code}${status === null ? "" : ` (${status})`}`);
  }
}

const interactionSchema = z.object({
  status: z.string(),
  steps: z.array(
    z.object({
      type: z.string(),
      content: z.array(z.object({ type: z.string(), text: z.string().optional() })).optional(),
    }),
  ),
});

/** Sends one interaction and returns the model's text output (a JSON string for these tasks). */
export async function geminiText(config: GeminiConfig, request: GeminiRequest, signal: AbortSignal): Promise<string> {
  const response = await (config.fetch ?? fetch)(GEMINI_ENDPOINT, {
    method: "POST",
    signal,
    headers: {
      // The key goes in a header, never in the URL, so it cannot end up in access logs.
      "x-goog-api-key": config.apiKey,
      "Content-Type": "application/json",
      "Api-Revision": GEMINI_API_REVISION,
    },
    body: JSON.stringify({
      model: config.model,
      system_instruction: request.system,
      input: request.input,
      // Not kept as a server-side conversation; each review or translation stands alone.
      store: false,
      response_format: { type: "text", mime_type: "application/json", schema: request.schema },
      generation_config: { max_output_tokens: request.maxOutputTokens },
    }),
  });
  if (!response.ok) {
    throw new GeminiError(response.status === 429 ? "quota_exceeded" : "http_error", response.status);
  }
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new GeminiError("invalid_response", response.status);
  }
  const parsed = interactionSchema.safeParse(body);
  if (!parsed.success) throw new GeminiError("invalid_response", response.status);
  if (parsed.data.status !== "completed") throw new GeminiError("not_completed", response.status);
  const text = parsed.data.steps
    .filter((step) => step.type === "model_output")
    .flatMap((step) => step.content ?? [])
    .filter((part) => part.type === "text" && typeof part.text === "string")
    .map((part) => part.text)
    .join("");
  if (!text) throw new GeminiError("invalid_response", response.status);
  return text;
}

/** Reads the Gemini settings; errors name the variable, never its value. */
export function geminiConfigFromEnv(env: Record<string, string | undefined>): GeminiConfig {
  const apiKey = env.GEMINI_API_KEY?.trim();
  if (!apiKey) throw new Error("GEMINI_API_KEY is not set");
  const model = env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
  if (!/^[a-z0-9][a-z0-9.-]*$/.test(model)) throw new Error("GEMINI_MODEL is invalid");
  return { apiKey, model };
}
