import { describe, expect, it } from "vitest";
import { validateReviewOutput, type PinnedPolicy } from "@/server/moderation/contract";
import { geminiModerationProvider, providerFromEnv } from "@/server/moderation/provider";
import { createTranslationGuard } from "@/server/translation/guard";
import { geminiTranslationProvider, translationOutputSchema, translationProviderFromEnv } from "@/server/translation/provider";
import { DEFAULT_GEMINI_MODEL, GEMINI_ENDPOINT, GeminiError, geminiConfigFromEnv, geminiText } from "./gemini";

// No network: every request goes to a recording fake fetch. Real calls are a separate Human Gate.

const KEY = "test-key-not-real-123";
type Call = { url: string; init: RequestInit; body: Record<string, unknown> };

function fakeFetch(answer: { status?: number; json?: unknown; text?: string }) {
  const calls: Call[] = [];
  const fetchImpl: typeof fetch = async (url, init = {}) => {
    calls.push({ url: String(url), init, body: JSON.parse(String(init.body)) as Record<string, unknown> });
    const body = answer.text ?? JSON.stringify(answer.json);
    return new Response(body, { status: answer.status ?? 200, headers: { "Content-Type": "application/json" } });
  };
  return { fetchImpl, calls };
}

const completed = (text: string) => ({
  id: "v1_x",
  status: "completed",
  object: "interaction",
  steps: [{ type: "thought", signature: "sig" }, { type: "model_output", content: [{ type: "text", text }] }],
});

const policy: PinnedPolicy = {
  version: 3,
  policy: {
    purpose: { ja: "目的", en: "purpose" },
    instructions: "judge",
    rules: [
      { id: "attack", ja: "攻撃", en: "attacks" },
      { id: "off_purpose", ja: "目的外", en: "off purpose" },
    ],
  },
  examples: [{ text: "例", language: "ja", expected: "publish", rule_ids: [] }],
};
const signal = () => new AbortController().signal;

describe("geminiText", () => {
  it("sends one stateless interaction with the key in a header only, and returns the model output", async () => {
    const { fetchImpl, calls } = fakeFetch({ json: completed('{"text":"hi"}') });
    const text = await geminiText(
      { apiKey: KEY, model: DEFAULT_GEMINI_MODEL, fetch: fetchImpl },
      { system: "rules", input: "post", schema: { type: "object" }, maxOutputTokens: 64 },
      signal(),
    );
    expect(text).toBe('{"text":"hi"}');
    expect(calls).toHaveLength(1);
    const [call] = calls;
    expect(call?.url).toBe(GEMINI_ENDPOINT);
    expect(call?.url).not.toContain(KEY);
    expect(new Headers(call?.init.headers).get("x-goog-api-key")).toBe(KEY);
    expect(JSON.stringify(call?.body)).not.toContain(KEY);
    expect(call?.body).toEqual({
      model: "gemini-3.1-flash-lite",
      system_instruction: "rules",
      input: "post",
      store: false,
      response_format: { type: "text", mime_type: "application/json", schema: { type: "object" } },
      generation_config: { max_output_tokens: 64 },
    });
  });

  it.each([
    [{ status: 429, json: { error: {} } }, "quota_exceeded"],
    [{ status: 400, json: { error: {} } }, "http_error"],
    [{ status: 503, text: "unavailable" }, "http_error"],
    [{ text: "not json" }, "invalid_response"],
    [{ json: { status: "completed", steps: [] } }, "invalid_response"],
    [{ json: { ...completed("x"), status: "in_progress" } }, "not_completed"],
  ])("fails without retrying and without the key in the error: %j", async (answer, code) => {
    const { fetchImpl, calls } = fakeFetch(answer);
    const run = geminiText({ apiKey: KEY, model: DEFAULT_GEMINI_MODEL, fetch: fetchImpl }, { system: "s", input: "i", schema: {}, maxOutputTokens: 8 }, signal());
    await expect(run).rejects.toBeInstanceOf(GeminiError);
    await expect(run).rejects.toMatchObject({ code });
    await run.catch((error: Error) => expect(error.message).not.toContain(KEY));
    expect(calls).toHaveLength(1); // one request, no automatic retry
  });

  it("reads the key and model from the environment, naming only the variable on errors", () => {
    expect(geminiConfigFromEnv({ GEMINI_API_KEY: KEY })).toEqual({ apiKey: KEY, model: "gemini-3.1-flash-lite" });
    expect(geminiConfigFromEnv({ GEMINI_API_KEY: KEY, GEMINI_MODEL: "gemini-3.5-flash-lite" }).model).toBe("gemini-3.5-flash-lite");
    expect(() => geminiConfigFromEnv({})).toThrow("GEMINI_API_KEY is not set");
    expect(() => geminiConfigFromEnv({ GEMINI_API_KEY: KEY, GEMINI_MODEL: "../x" })).toThrow("GEMINI_MODEL is invalid");
  });
});

describe("Gemini moderation provider", () => {
  it("sends only the pinned policy and the post text, limits rule ids to that version, and its answer passes validation", async () => {
    const answer = { decision: "reject", rule_ids: ["off_purpose"], certainty: "presumed", reason: "advice", user_message: "書き直してください" };
    const { fetchImpl, calls } = fakeFetch({ json: completed(JSON.stringify(answer)) });
    const provider = geminiModerationProvider({ apiKey: KEY, model: DEFAULT_GEMINI_MODEL, fetch: fetchImpl });
    const raw = await provider.review({ body: "相談したいです", language: "ja", policy }, signal());
    expect(validateReviewOutput(raw, policy)).toEqual({ ok: true, value: answer });
    const body = calls[0]?.body ?? {};
    expect(JSON.parse(String(body.input))).toEqual({ policy_version: 3, language: "ja", text: "相談したいです" });
    expect(String(body.system_instruction)).toContain("off_purpose: off purpose / 目的外");
    const schema = (body.response_format as { schema: { properties: { rule_ids: { items: { enum: string[] } } } } }).schema;
    expect(schema.properties.rule_ids.items.enum).toEqual(["attack", "off_purpose"]);
  });

  it("returns a malformed answer as is, so validation keeps the post reviewing", async () => {
    const { fetchImpl } = fakeFetch({ json: completed('{"decision":"publish"}') });
    const raw = await geminiModerationProvider({ apiKey: KEY, model: DEFAULT_GEMINI_MODEL, fetch: fetchImpl }).review({ body: "x", language: "en", policy }, signal());
    expect(validateReviewOutput(raw, policy).ok).toBe(false);
  });

  it("is selected by MODERATION_PROVIDER=gemini and needs the key", () => {
    expect(() => providerFromEnv({ MODERATION_PROVIDER: "gemini" })).toThrow("GEMINI_API_KEY is not set");
    expect(typeof providerFromEnv({ MODERATION_PROVIDER: "gemini", GEMINI_API_KEY: KEY, NODE_ENV: "production" }).review).toBe("function");
  });
});

describe("Gemini translation provider", () => {
  it("sends the text only with the translation policy, keys the cache by model and prompt version, and returns the parsed answer", async () => {
    const { fetchImpl, calls } = fakeFetch({ json: completed('{"text":"The morning light was beautiful."}') });
    const provider = geminiTranslationProvider({ apiKey: KEY, model: DEFAULT_GEMINI_MODEL, fetch: fetchImpl });
    expect(provider.engine).toBe("gemini:gemini-3.1-flash-lite:v1");
    const raw = await provider.translate({ text: "朝の光がきれいでした。", from: "ja", to: "en" }, signal());
    expect(translationOutputSchema.parse(raw)).toEqual({ text: "The morning light was beautiful." });
    const body = calls[0]?.body ?? {};
    expect(JSON.parse(String(body.input))).toEqual({ text: "朝の光がきれいでした。" });
    expect(String(body.system_instruction)).toContain("from Japanese into English");
    expect(String(body.system_instruction)).toContain("Do not add emotions, facts, people");
  });

  it("returns null for a non-JSON answer, which the service treats as a failure", async () => {
    const { fetchImpl } = fakeFetch({ json: completed("The morning light") });
    const raw = await geminiTranslationProvider({ apiKey: KEY, model: DEFAULT_GEMINI_MODEL, fetch: fetchImpl }).translate({ text: "x", from: "en", to: "ja" }, signal());
    expect(translationOutputSchema.safeParse(raw).success).toBe(false);
  });

  it("is selected by TRANSLATION_PROVIDER=gemini and needs the key", () => {
    expect(() => translationProviderFromEnv({ TRANSLATION_PROVIDER: "gemini" })).toThrow("GEMINI_API_KEY is not set");
    expect(translationProviderFromEnv({ TRANSLATION_PROVIDER: "gemini", GEMINI_API_KEY: KEY }).engine).toBe("gemini:gemini-3.1-flash-lite:v1");
  });
});

describe("translation guard", () => {
  it("does not retry a failed key until it expires and caps calls per minute", () => {
    let time = 0;
    const guard = createTranslationGuard({ perMinute: 2, failureTtlMs: 1000, now: () => time });
    expect(guard.allow("a")).toBe(true);
    guard.failed("a");
    expect(guard.allow("a")).toBe(false);
    time = 1000;
    expect(guard.allow("a")).toBe(true); // second call in this minute
    expect(guard.allow("b")).toBe(false); // over the cap
    time = 61_000;
    expect(guard.allow("b")).toBe(true);
  });
});
