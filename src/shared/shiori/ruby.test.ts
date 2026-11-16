import { createHash } from "node:crypto";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RubyText } from "@/app/_components/ruby-text";
import { SHIORI_ENTRIES } from "./entries";
import { shioriView } from "./pick";
import { hasKanji, plainText, rubyProblem, rubyTextSchema, type RubySegment } from "./ruby";

/**
 * SHA-256 of the Japanese text of each entry as approved before readings were added
 * (main a4921e7, 2026-11-16). The segments must join to exactly these texts.
 */
const APPROVED: Record<string, { body: string; author: string; work: string; era: string }> = {
  "hojoki-river": { body: "923c1672629a52c69dfcb55e6046a82d61188ff2541d3d8da00bb5c09a863daf", author: "a40690b92545b17e8b008ec02a07764e3994d864ac3928080cac1e38ccda1d8b", work: "2de7beacc4da32922f5d06ec42111136b23a1bec0f285a3004d0ee72f3e36963", era: "58e958e0927f8d727d0387f5352ae3156ae5d04f973c2f42e60b23ae8eeb9bf7" },
  "hosomichi-tsukihi": { body: "5a96197389e2c017b356710a8c13386db1db8d0fb2926c406b260b7793483034", author: "f02821f540ab7f449f0ab40f604072b2bc792c8bc4e8f8339dd63f2c910aca41", work: "9a89629860d1e1f8a4999ab365101980e8e845d9e824942b39ac1f2ec4086dd9", era: "abb6c25225fed6af4d55e88c79da6b001c3c0809609014d0c835ad0482da6c86" },
  "hosomichi-shizukasa": { body: "5b3b8fd8f9a652c93042ba696bb174c4a4fcab90e3c6d81c9b03bf7db56566a3", author: "f02821f540ab7f449f0ab40f604072b2bc792c8bc4e8f8339dd63f2c910aca41", work: "9a89629860d1e1f8a4999ab365101980e8e845d9e824942b39ac1f2ec4086dd9", era: "abb6c25225fed6af4d55e88c79da6b001c3c0809609014d0c835ad0482da6c86" },
  "hosomichi-samidare": { body: "1a203e2f986a3959596244efbb9c74253d43f16299bce9c3af25dad5896e0194", author: "f02821f540ab7f449f0ab40f604072b2bc792c8bc4e8f8339dd63f2c910aca41", work: "9a89629860d1e1f8a4999ab365101980e8e845d9e824942b39ac1f2ec4086dd9", era: "abb6c25225fed6af4d55e88c79da6b001c3c0809609014d0c835ad0482da6c86" },
  "hosomichi-araumi": { body: "87637e57a07fc547982cca282993c6aa523c624f64c300d7c29b33deebd391a0", author: "f02821f540ab7f449f0ab40f604072b2bc792c8bc4e8f8339dd63f2c910aca41", work: "9a89629860d1e1f8a4999ab365101980e8e845d9e824942b39ac1f2ec4086dd9", era: "abb6c25225fed6af4d55e88c79da6b001c3c0809609014d0c835ad0482da6c86" },
  "ichiaku-shibutami": { body: "d99d8733f6335d57ee337c2397586da67a4e1945a50df6aa0043916651d48fa4", author: "812744c7d38517eaf57389d497fe3958f7e8338a0f7a117fb990f35add58b230", work: "72e8df336c8c3b9b95b799ae89c1083ce6c37ba94a39e39e7238667a4938ce00", era: "a7fb590cd51f9b900239cd221ba5f0a5ede631da164097a249ad3bfda96131b5" },
  "kusamakura-haru": { body: "06772c096eeec00faf4084ee21a2c88416c255d626badac7c79f62807b2d7926", author: "bb1278630c46b33097acd355b5561a589127dbad74ae650645fefd4de9965a52", work: "71a0a36d10c61f610e4417d3de1b07e349fe2625219a2bb5cbb9e3ec7cd3eb92", era: "a7fb590cd51f9b900239cd221ba5f0a5ede631da164097a249ad3bfda96131b5" },
  "ichiaku-furusato": { body: "cf10e871c74482056236d2f993f4111061e697f7aa230e338c380a34d47e4706", author: "812744c7d38517eaf57389d497fe3958f7e8338a0f7a117fb990f35add58b230", work: "72e8df336c8c3b9b95b799ae89c1083ce6c37ba94a39e39e7238667a4938ce00", era: "a7fb590cd51f9b900239cd221ba5f0a5ede631da164097a249ad3bfda96131b5" },
  "walden-lake": { body: "ad7f7be62c34e7bc4e75ee9f375ee625942eeef0cc64c9a9d7a8812dd950c805", author: "41bc198b5328c5950078f1ed0fad4698630bbbacf436162a060c6b1f1dbfc64e", work: "1d3207ede4b438c43cd151a81e8272cedbe77483fe56ff09a1187e42b1ce7f05", era: "f2331ab4266f720ab599ee0870f2ba9369bd4d8a36945bae8cf7b03ed74cc981" },
  "leaves-grass-child": { body: "ec898146ca81dced937a27ddab43ffba4dee38f640aae1ea881849ac8f8ba71b", author: "14c24d9b5f8b0916b9ee2af12b4301d70ac3338847bfa7a74830781c25026958", work: "bb45b44d6dbe4ea25e93b97b98775a29bed7610a73668319c4b4e1c20a89332f", era: "f2331ab4266f720ab599ee0870f2ba9369bd4d8a36945bae8cf7b03ed74cc981" },
  "endymion-beauty": { body: "937f63fa20ef83d1b4c42dfac521139dfb5b8628381c9b611077f095717a801c", author: "578edddbc2b350ddc7dc41596acae918afd61385b494db70b57e57b6db5e8448", work: "fcf6200fc017f86c49c7fa3d7a4db8ca48422f3e42e8302f0ee2d476355980b5", era: "f2331ab4266f720ab599ee0870f2ba9369bd4d8a36945bae8cf7b03ed74cc981" },
  "dickinson-a-day": { body: "cf773d867555904ff9f84c38b37d46ec81e060fd677d0d85ef9e4c034beb3f9b", author: "a9de8283026d904ab1def3f5446fbb3e34531fff4f0e4d5d4803629a940cb549", work: "77eaf3994157dabbd65c4e2fcdb095dab28891ccbdc7a784afa773ea629431da", era: "f2331ab4266f720ab599ee0870f2ba9369bd4d8a36945bae8cf7b03ed74cc981" },
  "dickinson-autumn": { body: "ec2031e9a9ee82cf0f45809f57d5bc50b0ebac494bddb9dab47ff22e56fa7824", author: "a9de8283026d904ab1def3f5446fbb3e34531fff4f0e4d5d4803629a940cb549", work: "77eaf3994157dabbd65c4e2fcdb095dab28891ccbdc7a784afa773ea629431da", era: "f2331ab4266f720ab599ee0870f2ba9369bd4d8a36945bae8cf7b03ed74cc981" },
  "singsong-wind": { body: "24ce89bd17a12d4876b931af1083a1dc28c69d3f77dae8ba364383a65b9ea783", author: "e717d49df2fe25d95442f286e85e5c582d2d4a14150fa73bdf732da48dc4ed35", work: "eff287d26ef434d3f9a4c148b38821da24af12d2557a97cdc5cb46f1719adcda", era: "f2331ab4266f720ab599ee0870f2ba9369bd4d8a36945bae8cf7b03ed74cc981" },
  "nature-attentive-eye": { body: "0d00faa3a0f856e08b84e3199c8a31948a074beecf22a048478a2286f7f4bd6b", author: "1972a2cf4f2f736aeb3d5b2b73e5d1523ccc22fd961502db0bc74af19346565e", work: "4f12408398369b19b2617b36f1eca59f1e4cb6faca15412c1d1ac8570a331890", era: "f2331ab4266f720ab599ee0870f2ba9369bd4d8a36945bae8cf7b03ed74cc981" },
};
const sha256 = (value: string) => createHash("sha256").update(value, "utf8").digest("hex");

/** Every Japanese field the page shows: the body (original or translation), author, work and era. */
const japaneseFields = () =>
  SHIORI_ENTRIES.map((entry) => {
    const view = shioriView(entry, "ja");
    return { id: entry.id, body: view.text, author: view.author, work: view.work, era: view.era };
  });

describe("ruby rules", () => {
  it("accepts kanji with readings and plain kana and punctuation between them", () => {
    const ok: RubySegment[] = [{ text: "月日", reading: "つきひ" }, { text: "は" }, { text: "旅人", reading: "たびびと" }, { text: "也", reading: "なり" }, { text: "。" }];
    expect(rubyProblem(ok)).toBeNull();
    expect(rubyTextSchema.safeParse(ok).success).toBe(true);
  });
  it.each([
    [[{ text: "月日は" }], "kanji without a reading"],
    [[{ text: "月日は", reading: "つきひは" }], "a reading may only sit on kanji"],
    [[{ text: "は", reading: "は" }], "a reading may only sit on kanji"],
    [[{ text: "月", reading: "ツキ" }], "the reading must be hiragana"],
    [[{ text: "月", reading: "tsuki" }], "the reading must be hiragana"],
    [[{ text: "月", reading: "つき" }, { text: "は" }, { text: "。" }], "plain segments must be joined"],
    [[{ text: "" }], "empty text"],
  ] as [RubySegment[], string][])("refuses %j (%s)", (segments, reason) => {
    expect(rubyProblem(segments)).toContain(reason);
    expect(rubyTextSchema.safeParse(segments).success).toBe(false);
  });
  it("counts 々 as part of a kanji word", () => {
    expect(hasKanji("々")).toBe(true);
    expect(rubyProblem([{ text: "刻々", reading: "こっこく" }])).toBeNull();
  });
});

describe("ruby on the approved entries", () => {
  it("still has every entry approved before readings were added", () => {
    const ids = new Set(SHIORI_ENTRIES.map((entry) => entry.id));
    expect(Object.keys(APPROVED).filter((id) => !ids.has(id))).toEqual([]);
  });
  // Entries approved later carry readings from the start; their text is approved with them.
  it.each(japaneseFields().filter(({ id }) => id in APPROVED))("$id: joins to exactly the approved text", ({ id, body, author, work, era }) => {
    expect({ body: sha256(plainText(body)), author: sha256(plainText(author)), work: sha256(plainText(work)), era: sha256(plainText(era)) }).toEqual(APPROVED[id]);
  });
  it.each(japaneseFields())("$id: no kanji without a reading, no reading on kana", ({ body, author, work, era }) => {
    for (const segments of [body, author, work, era]) {
      expect(rubyProblem(segments)).toBeNull();
      for (const segment of segments) expect(Boolean(segment.reading), segment.text).toBe(hasKanji(segment.text));
    }
  });
  it("leaves English text without readings", () => {
    for (const entry of SHIORI_ENTRIES) {
      const view = shioriView(entry, "en");
      for (const segments of [view.text, view.author, view.work, view.era]) expect(segments.every((segment) => segment.reading === undefined)).toBe(true);
    }
  });
});

describe("display", () => {
  it("renders readings with <ruby> and <rt> and plain text as is", () => {
    const html = renderToStaticMarkup(createElement(RubyText, { segments: [{ text: "行", reading: "ゆ" }, { text: "く\n" }, { text: "川", reading: "かわ" }] }));
    expect(html).toBe("<ruby>行<rt>ゆ</rt></ruby>く\n<ruby>川<rt>かわ</rt></ruby>");
  });
});
