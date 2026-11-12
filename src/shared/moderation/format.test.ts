import { describe, expect, it } from "vitest";
import { checkFormat } from "./format";

describe("checkFormat", () => {
  it.each([
    "朝の光がきれいだった。",
    "今日は「いい日」だった！ありがとう。",
    "雨（小雨）のあとに虹が出た。",
    "The barista remembered my name (again!) today.",
    "Café au lait, naïve, résumé — all fine.",
    "Score: 3-2, at 9:30. Wow?!",
    "Une journée très douce.",
    "2つのことに気づいた：空と海。",
    "e-mail me never",
    "(笑) is fine because it is a word",
  ])("lets %j through", (text) => {
    expect(checkFormat(text)).toEqual([]);
  });

  it.each([
    ["今日はいい日😊", ["format_emoji"]],
    ["花が咲いた🌸", ["format_emoji"]],
    ["Japan 🇯🇵", ["format_emoji"]],
    ["first 1️⃣", ["format_emoji"]],
    ["heart ❤️", ["format_emoji"]],
  ])("finds emoji in %j", (text, rules) => {
    expect(checkFormat(text)).toEqual(rules);
  });

  it.each(["うれしい(^_^)", "やった（＾▽＾）", "つかれた(；´Д｀)", "ほっこり(*´ω｀*)", "まあいいか ^^", "orz", "Thanks :)", "sad T_T", "ok m(_ _)m"])(
    "finds a kaomoji in %j",
    (text) => {
      expect(checkFormat(text)).toContain("format_kaomoji");
    },
  );

  it.each([
    "see https://example.com/page",
    "www.example.org",
    "mail me at someone@example.com",
    "visit example.jp for more",
    "find it on shop.example.co.jp",
  ])("finds a link in %j", (text) => {
    expect(checkFormat(text)).toContain("format_link");
  });

  it("reports several rules in a fixed order", () => {
    expect(checkFormat("見て😊 https://example.com (^_^)")).toEqual(["format_emoji", "format_kaomoji", "format_link"]);
  });

  it("does not treat a sentence ending with a dot and a word as a domain", () => {
    expect(checkFormat("It was late.Then it rained.")).toEqual([]);
    expect(checkFormat("その日は晴れ.明日も.")).toEqual([]);
  });
});
