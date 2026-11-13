import { describe, expect, it } from "vitest";
import { localFakeTranslationProvider, translationOutputSchema, translationProviderFromEnv, unconfiguredTranslationProvider } from "./provider";

describe("translation provider selection", () => {
  it("translates nothing unless a provider is configured", () => {
    expect(translationProviderFromEnv({})).toBe(unconfiguredTranslationProvider);
    expect(translationProviderFromEnv({ TRANSLATION_PROVIDER: "something-else" })).toBe(unconfiguredTranslationProvider);
  });

  it("refuses the local fake in production", () => {
    expect(translationProviderFromEnv({ TRANSLATION_PROVIDER: "local-fake", NODE_ENV: "development" })).toBe(localFakeTranslationProvider);
    expect(() => translationProviderFromEnv({ TRANSLATION_PROVIDER: "local-fake", NODE_ENV: "production" })).toThrow(/not allowed/);
  });

  it("gives the fake's answer in the contract's shape, visibly marked", async () => {
    const raw = await localFakeTranslationProvider.translate({ text: "朝の光", from: "ja", to: "en" }, new AbortController().signal);
    expect(translationOutputSchema.parse(raw)).toEqual({ text: "[en] 朝の光" });
  });
});
