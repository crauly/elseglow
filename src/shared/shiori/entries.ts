import { z } from "zod";
import { rubyTextSchema } from "./ruby";

/**
 * 言の葉のしおり (ADR-003): words left by people of the past, chosen by the operator.
 * Static data only: no DB, no AI and no translation at request time. An entry is added only
 * after the user has checked the source, the translation and the rights basis (ADR-003 5.2–5.5).
 */
const text = z.string().trim().min(1);
/** Names and eras: in Japanese with readings (ruby.ts), in English plain text. */
const name = z.strictObject({ ja: rubyTextSchema, en: text });

const common = {
  /** Stable, URL-safe id used by the "another" link. */
  id: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  author: name,
  work: name,
  /** A historical period, not a timestamp: ja the era name (with readings), en the era and century. */
  era: name,
  record: z.strictObject({
    /** Where in the work: chapter, section, poem title or page. */
    locator: text,
    /** The edition the text was checked against. */
    edition: text,
    checkedOn: z.iso.date(),
    /** Why the original may be published: the author's death year and first publication. */
    rights: text,
    /** Who made the translation, and from which text. */
    translator: text,
  }),
};

/**
 * The words as written, in Japanese or English only (ADR-003 4.4), and their translation into the
 * other UI language. Whichever side is Japanese is stored as ruby segments, never twice.
 */
export const shioriEntrySchema = z.union([
  z.strictObject({ ...common, original: z.strictObject({ language: z.literal("ja"), segments: rubyTextSchema }), translation: text }),
  z.strictObject({ ...common, original: z.strictObject({ language: z.literal("en"), text }), translation: rubyTextSchema }),
]);
export type ShioriEntry = z.infer<typeof shioriEntrySchema>;

/** Below this many entries the page and its link stay hidden (ADR-003 5.5, SH-13). */
export const SHIORI_MIN_ENTRIES = 10;

// Kiro compared each original below character by character with the edition in `record.edition`
// on `record.checkedOn`. Translations are Elseglow's own (ADR-003 5.3).
const AOZORA = "青空文庫";
const GUTENBERG = "Project Gutenberg";
const CHECKED = "2026-11-14";
const TRANSLATOR = "Elseglow (Kiro draft, pending the user's check)";

/** Published entries. Changed only through a data PR that the user checks and merges (ADR-003 5.5). */
export const SHIORI_ENTRIES: readonly ShioriEntry[] = [
  {
    id: "hojoki-river",
    original: { language: "ja", segments: [{ text: "行", reading: "ゆ" }, { text: "く" }, { text: "川", reading: "かわ" }, { text: "のながれは" }, { text: "絶", reading: "た" }, { text: "えずして、しかも" }, { text: "本", reading: "もと" }, { text: "の" }, { text: "水", reading: "みず" }, { text: "にあらず。よどみに" }, { text: "浮", reading: "うか" }, { text: "ぶうたかたは、かつ" }, { text: "消", reading: "き" }, { text: "えかつ" }, { text: "結", reading: "むす" }, { text: "びて" }, { text: "久", reading: "ひさ" }, { text: "しくとゞまることなし。" }] },
    translation: "The flowing river never stops, and yet its water is never the same water. The foam that floats on its still pools vanishes and forms again, and never stays for long.",
    author: { ja: [{ text: "鴨", reading: "かもの" }, { text: "長明", reading: "ちょうめい" }], en: "Kamo no Chōmei" },
    work: { ja: [{ text: "方丈記", reading: "ほうじょうき" }], en: "Hōjōki" },
    era: { ja: [{ text: "鎌倉", reading: "かまくら" }, { text: "時代", reading: "じだい" }], en: "Kamakura period, 13th century" },
    record: { locator: "冒頭", edition: `${AOZORA} 図書カード975（底本：國文大觀 日記草子部、明文社）`, checkedOn: CHECKED, rights: "Author died 1216; written 1212. Public domain in Japan and the US (ADR-003 5.4).", translator: TRANSLATOR },
  },
  {
    id: "hosomichi-tsukihi",
    original: { language: "ja", segments: [{ text: "月日", reading: "つきひ" }, { text: "は" }, { text: "百代", reading: "はくたい" }, { text: "の" }, { text: "過客", reading: "かかく" }, { text: "にして、" }, { text: "行", reading: "ゆき" }, { text: "かふ" }, { text: "年", reading: "とし" }, { text: "も" }, { text: "又", reading: "また" }, { text: "旅人", reading: "たびびと" }, { text: "也", reading: "なり" }, { text: "。" }] },
    translation: "The months and days are travelers of a hundred ages, and the years that come and go are travelers too.",
    author: { ja: [{ text: "松尾", reading: "まつお" }, { text: "芭蕉", reading: "ばしょう" }], en: "Matsuo Bashō" },
    work: { ja: [{ text: "おくのほそ" }, { text: "道", reading: "みち" }], en: "Oku no Hosomichi" },
    era: { ja: [{ text: "江戸", reading: "えど" }, { text: "時代", reading: "じだい" }], en: "Edo period, 17th century" },
    record: { locator: "冒頭", edition: `${AOZORA} 図書カード61619（杉浦正一郎校註、本文は素龍清書本。底本：芭蕉 おくのほそ道、岩波版ほるぷ図書館文庫。親本：岩波文庫 1957）`, checkedOn: CHECKED, rights: "Author died 1694; first printed 1702. Public domain in Japan and the US (ADR-003 5.4).", translator: TRANSLATOR },
  },
  {
    id: "hosomichi-shizukasa",
    original: { language: "ja", segments: [{ text: "閑", reading: "しずか" }, { text: "さや" }, { text: "岩", reading: "いわ" }, { text: "にしみ" }, { text: "入", reading: "いる" }, { text: "蝉", reading: "せみ" }, { text: "の" }, { text: "聲", reading: "こえ" }] },
    translation: "Stillness:\ninto the rocks it seeps,\nthe cicada's voice",
    author: { ja: [{ text: "松尾", reading: "まつお" }, { text: "芭蕉", reading: "ばしょう" }], en: "Matsuo Bashō" },
    work: { ja: [{ text: "おくのほそ" }, { text: "道", reading: "みち" }], en: "Oku no Hosomichi" },
    era: { ja: [{ text: "江戸", reading: "えど" }, { text: "時代", reading: "じだい" }], en: "Edo period, 17th century" },
    record: { locator: "立石寺", edition: `${AOZORA} 図書カード61619（杉浦正一郎校註、本文は素龍清書本。底本：芭蕉 おくのほそ道、岩波版ほるぷ図書館文庫。親本：岩波文庫 1957）`, checkedOn: CHECKED, rights: "Author died 1694; first printed 1702. Public domain in Japan and the US (ADR-003 5.4).", translator: TRANSLATOR },
  },
  {
    id: "hosomichi-samidare",
    original: { language: "ja", segments: [{ text: "五月雨", reading: "さみだれ" }, { text: "をあつめて" }, { text: "早", reading: "はや" }, { text: "し" }, { text: "最上川", reading: "もがみがわ" }] },
    translation: "Gathering the early summer rains,\nhow swiftly it runs,\nthe Mogami River",
    author: { ja: [{ text: "松尾", reading: "まつお" }, { text: "芭蕉", reading: "ばしょう" }], en: "Matsuo Bashō" },
    work: { ja: [{ text: "おくのほそ" }, { text: "道", reading: "みち" }], en: "Oku no Hosomichi" },
    era: { ja: [{ text: "江戸", reading: "えど" }, { text: "時代", reading: "じだい" }], en: "Edo period, 17th century" },
    record: { locator: "最上川", edition: `${AOZORA} 図書カード61619（杉浦正一郎校註、本文は素龍清書本。底本：芭蕉 おくのほそ道、岩波版ほるぷ図書館文庫。親本：岩波文庫 1957）`, checkedOn: CHECKED, rights: "Author died 1694; first printed 1702. Public domain in Japan and the US (ADR-003 5.4).", translator: TRANSLATOR },
  },
  {
    id: "hosomichi-araumi",
    original: { language: "ja", segments: [{ text: "荒海", reading: "あらうみ" }, { text: "や" }, { text: "佐渡", reading: "さど" }, { text: "によこたふ" }, { text: "天河", reading: "あまのがわ" }] },
    translation: "A rough sea,\nstretching toward Sado Island,\nthe Milky Way",
    author: { ja: [{ text: "松尾", reading: "まつお" }, { text: "芭蕉", reading: "ばしょう" }], en: "Matsuo Bashō" },
    work: { ja: [{ text: "おくのほそ" }, { text: "道", reading: "みち" }], en: "Oku no Hosomichi" },
    era: { ja: [{ text: "江戸", reading: "えど" }, { text: "時代", reading: "じだい" }], en: "Edo period, 17th century" },
    record: { locator: "越後路", edition: `${AOZORA} 図書カード61619（杉浦正一郎校註、本文は素龍清書本。底本：芭蕉 おくのほそ道、岩波版ほるぷ図書館文庫。親本：岩波文庫 1957）`, checkedOn: CHECKED, rights: "Author died 1694; first printed 1702. Public domain in Japan and the US (ADR-003 5.4).", translator: TRANSLATOR },
  },
  {
    id: "ichiaku-shibutami",
    original: { language: "ja", segments: [{ text: "かにかくに" }, { text: "渋民村", reading: "しぶたみむら" }, { text: "は" }, { text: "恋", reading: "こい" }, { text: "しかり\nおもひでの" }, { text: "山", reading: "やま" }, { text: "\nおもひでの" }, { text: "川", reading: "かわ" }] },
    translation: "One way or another,\nI long for Shibutami village,\nthe mountain of memory,\nthe river of memory",
    author: { ja: [{ text: "石川", reading: "いしかわ" }, { text: "啄木", reading: "たくぼく" }], en: "Ishikawa Takuboku" },
    work: { ja: [{ text: "一握", reading: "いちあく" }, { text: "の" }, { text: "砂", reading: "すな" }], en: "A Handful of Sand" },
    era: { ja: [{ text: "明治", reading: "めいじ" }, { text: "時代", reading: "じだい" }], en: "Meiji period, early 20th century" },
    record: { locator: "煙 二", edition: `${AOZORA} 図書カード816（底本：日本文学全集12、集英社。親本：一握の砂、東雲堂書店）`, checkedOn: CHECKED, rights: "Author died 1912; first published 1910. Public domain in Japan and the US (ADR-003 5.4).", translator: TRANSLATOR },
  },
  {
    id: "kusamakura-haru",
    original: { language: "ja", segments: [{ text: "春", reading: "はる" }, { text: "は" }, { text: "眠", reading: "ねむ" }, { text: "くなる。" }, { text: "猫", reading: "ねこ" }, { text: "は" }, { text: "鼠", reading: "ねずみ" }, { text: "を" }, { text: "捕", reading: "と" }, { text: "る" }, { text: "事", reading: "こと" }, { text: "を" }, { text: "忘", reading: "わす" }, { text: "れ、" }, { text: "人間", reading: "にんげん" }, { text: "は" }, { text: "借金", reading: "しゃっきん" }, { text: "のある" }, { text: "事", reading: "こと" }, { text: "を" }, { text: "忘", reading: "わす" }, { text: "れる。" }] },
    translation: "In spring one grows sleepy. The cat forgets to catch mice, and people forget that they owe money.",
    author: { ja: [{ text: "夏目", reading: "なつめ" }, { text: "漱石", reading: "そうせき" }], en: "Natsume Sōseki" },
    work: { ja: [{ text: "草枕", reading: "くさまくら" }], en: "Kusamakura" },
    era: { ja: [{ text: "明治", reading: "めいじ" }, { text: "時代", reading: "じだい" }], en: "Meiji period, early 20th century" },
    record: { locator: "一", edition: `${AOZORA} 図書カード776（底本：夏目漱石全集3、ちくま文庫）`, checkedOn: CHECKED, rights: "Author died 1916; first published 1906 (新小説). Public domain in Japan and the US (ADR-003 5.4).", translator: TRANSLATOR },
  },
  {
    id: "ichiaku-furusato",
    original: { language: "ja", segments: [{ text: "ふるさとの" }, { text: "訛", reading: "なまり" }, { text: "なつかし\n" }, { text: "停車場", reading: "ていしゃば" }, { text: "の" }, { text: "人", reading: "ひと" }, { text: "ごみの" }, { text: "中", reading: "なか" }, { text: "に\nそを" }, { text: "聴", reading: "き" }, { text: "きにゆく" }] },
    translation: "Missing the accent of home,\nI go into the crowds at the station\nto hear it spoken",
    author: { ja: [{ text: "石川", reading: "いしかわ" }, { text: "啄木", reading: "たくぼく" }], en: "Ishikawa Takuboku" },
    work: { ja: [{ text: "一握", reading: "いちあく" }, { text: "の" }, { text: "砂", reading: "すな" }], en: "A Handful of Sand" },
    era: { ja: [{ text: "明治", reading: "めいじ" }, { text: "時代", reading: "じだい" }], en: "Meiji period, early 20th century" },
    record: { locator: "煙 二", edition: `${AOZORA} 図書カード816（底本：日本文学全集12、集英社。親本：一握の砂、東雲堂書店）`, checkedOn: CHECKED, rights: "Author died 1912; first published 1910. Public domain in Japan and the US (ADR-003 5.4).", translator: TRANSLATOR },
  },
  {
    id: "walden-lake",
    original: { language: "en", text: "A lake is the landscape’s most beautiful and expressive feature. It is earth’s eye; looking into which the beholder measures the depth of his own nature." },
    translation: [{ text: "湖", reading: "みずうみ" }, { text: "は、" }, { text: "風景", reading: "ふうけい" }, { text: "のなかでいちばん" }, { text: "美", reading: "うつく" }, { text: "しく、" }, { text: "表情", reading: "ひょうじょう" }, { text: "ゆたかなものだ。それは" }, { text: "大地", reading: "だいち" }, { text: "の" }, { text: "瞳", reading: "ひとみ" }, { text: "であり、のぞきこむ" }, { text: "人", reading: "ひと" }, { text: "は、" }, { text: "自分自身", reading: "じぶんじしん" }, { text: "の" }, { text: "本性", reading: "ほんしょう" }, { text: "の" }, { text: "深", reading: "ふか" }, { text: "さを" }, { text: "測", reading: "はか" }, { text: "る。" }],
    author: { ja: [{ text: "ヘンリー・デイヴィッド・ソロー" }], en: "Henry David Thoreau" },
    work: { ja: [{ text: "ウォールデン" }], en: "Walden" },
    era: { ja: [{ text: "19" }, { text: "世紀", reading: "せいき" }], en: "19th century" },
    record: { locator: "The Ponds", edition: `${GUTENBERG} eBook #205`, checkedOn: CHECKED, rights: "Author died 1862; first published 1854. Public domain in Japan and the US (ADR-003 5.4).", translator: TRANSLATOR },
  },
  {
    id: "leaves-grass-child",
    original: { language: "en", text: "A child said What is the grass? fetching it to me with full hands;\nHow could I answer the child? I do not know what it is any more than he." },
    translation: [{ text: "子", reading: "こ" }, { text: "どもが、" }, { text: "草", reading: "くさ" }, { text: "ってなに、と" }, { text: "言", reading: "い" }, { text: "って、" }, { text: "両手", reading: "りょうて" }, { text: "いっぱいに" }, { text: "草", reading: "くさ" }, { text: "を" }, { text: "持", reading: "も" }, { text: "ってきた。\nどう" }, { text: "答", reading: "こた" }, { text: "えられただろう。それが" }, { text: "何", reading: "なん" }, { text: "なのか、わたしもその" }, { text: "子", reading: "こ" }, { text: "と" }, { text: "同", reading: "おな" }, { text: "じくらいしか" }, { text: "知", reading: "し" }, { text: "らない。" }],
    author: { ja: [{ text: "ウォルト・ホイットマン" }], en: "Walt Whitman" },
    work: { ja: [{ text: "草", reading: "くさ" }, { text: "の" }, { text: "葉", reading: "は" }], en: "Leaves of Grass" },
    era: { ja: [{ text: "19" }, { text: "世紀", reading: "せいき" }], en: "19th century" },
    record: { locator: "Song of Myself, 6", edition: `${GUTENBERG} eBook #1322`, checkedOn: CHECKED, rights: "Author died 1892; this edition 1891–92. Public domain in Japan and the US (ADR-003 5.4).", translator: TRANSLATOR },
  },
  {
    id: "endymion-beauty",
    original: { language: "en", text: "A thing of beauty is a joy for ever:\nIts loveliness increases; it will never\nPass into nothingness; but still will keep\nA bower quiet for us, and a sleep\nFull of sweet dreams, and health, and quiet breathing." },
    translation: [{ text: "美", reading: "うつく" }, { text: "しいものは、いつまでも" }, { text: "喜", reading: "よろこ" }, { text: "びとなる。\nそのうるわしさは" }, { text: "増", reading: "ま" }, { text: "してゆき、\n" }, { text: "決", reading: "けっ" }, { text: "して" }, { text: "無", reading: "む" }, { text: "に" }, { text: "帰", reading: "き" }, { text: "することはない。それは" }, { text: "変", reading: "か" }, { text: "わらず\nわたしたちのために" }, { text: "静", reading: "しず" }, { text: "かな" }, { text: "木陰", reading: "こかげ" }, { text: "を" }, { text: "保", reading: "たも" }, { text: "ち、\n" }, { text: "甘", reading: "あま" }, { text: "い" }, { text: "夢", reading: "ゆめ" }, { text: "と、" }, { text: "健", reading: "すこ" }, { text: "やかさと、" }, { text: "静", reading: "しず" }, { text: "かな" }, { text: "息", reading: "いき" }, { text: "づかいに" }, { text: "満", reading: "み" }, { text: "ちた" }, { text: "眠", reading: "ねむ" }, { text: "りを" }, { text: "保", reading: "たも" }, { text: "ってくれる。" }],
    author: { ja: [{ text: "ジョン・キーツ" }], en: "John Keats" },
    work: { ja: [{ text: "エンディミオン" }], en: "Endymion" },
    era: { ja: [{ text: "19" }, { text: "世紀", reading: "せいき" }], en: "19th century" },
    record: { locator: "Book I, lines 1–5", edition: `${GUTENBERG} eBook #24280`, checkedOn: CHECKED, rights: "Author died 1821; first published 1818. Public domain in Japan and the US (ADR-003 5.4).", translator: TRANSLATOR },
  },
  {
    id: "dickinson-a-day",
    original: { language: "en", text: "I'll tell you how the sun rose, --\nA ribbon at a time.\nThe steeples swam in amethyst,\nThe news like squirrels ran." },
    translation: [{ text: "日", reading: "ひ" }, { text: "がどんなふうに" }, { text: "昇", reading: "のぼ" }, { text: "ったか、" }, { text: "話", reading: "はな" }, { text: "しましょう――\nリボンを" }, { text: "一本", reading: "いっぽん" }, { text: "ずつ。\n" }, { text: "尖塔", reading: "せんとう" }, { text: "は" }, { text: "紫水晶", reading: "むらさきずいしょう" }, { text: "の" }, { text: "色", reading: "いろ" }, { text: "のなかを" }, { text: "泳", reading: "およ" }, { text: "ぎ、\n" }, { text: "知", reading: "し" }, { text: "らせはリスのように" }, { text: "駆", reading: "か" }, { text: "けていった。" }],
    author: { ja: [{ text: "エミリー・ディキンソン" }], en: "Emily Dickinson" },
    work: { ja: [{ text: "詩集", reading: "ししゅう" }], en: "Poems" },
    era: { ja: [{ text: "19" }, { text: "世紀", reading: "せいき" }], en: "19th century" },
    record: { locator: "III. Nature, XXII. A Day", edition: `${GUTENBERG} eBook #12242 (First Series, 1890)`, checkedOn: CHECKED, rights: "Author died 1886; first published 1890. Public domain in Japan and the US (ADR-003 5.4).", translator: TRANSLATOR },
  },
  {
    id: "dickinson-autumn",
    original: { language: "en", text: "The morns are meeker than they were,\nThe nuts are getting brown;\nThe berry's cheek is plumper,\nThe rose is out of town." },
    translation: [{ text: "朝", reading: "あさ" }, { text: "は" }, { text: "前", reading: "まえ" }, { text: "よりおだやかになり\n" }, { text: "木", reading: "こ" }, { text: "の" }, { text: "実", reading: "み" }, { text: "は" }, { text: "茶色", reading: "ちゃいろ" }, { text: "くなってゆく\nベリーの" }, { text: "頬", reading: "ほお" }, { text: "はふっくらとして\nバラは" }, { text: "町", reading: "まち" }, { text: "を" }, { text: "留守", reading: "るす" }, { text: "にしている" }],
    author: { ja: [{ text: "エミリー・ディキンソン" }], en: "Emily Dickinson" },
    work: { ja: [{ text: "詩集", reading: "ししゅう" }], en: "Poems" },
    era: { ja: [{ text: "19" }, { text: "世紀", reading: "せいき" }], en: "19th century" },
    record: { locator: "III. Nature, XXVIII. Autumn", edition: `${GUTENBERG} eBook #12242 (First Series, 1890)`, checkedOn: CHECKED, rights: "Author died 1886; first published 1890. Public domain in Japan and the US (ADR-003 5.4).", translator: TRANSLATOR },
  },
  {
    id: "singsong-wind",
    original: { language: "en", text: "Who has seen the wind?\nNeither I nor you:\nBut when the leaves hang trembling\nThe wind is passing thro’." },
    translation: [{ text: "風", reading: "かぜ" }, { text: "を" }, { text: "見", reading: "み" }, { text: "たのはだれでしょう\nわたしもあなたも" }, { text: "見", reading: "み" }, { text: "ていない\nけれど" }, { text: "木", reading: "こ" }, { text: "の" }, { text: "葉", reading: "は" }, { text: "がふるえているとき\n" }, { text: "風", reading: "かぜ" }, { text: "はそこを" }, { text: "通", reading: "とお" }, { text: "っている" }],
    author: { ja: [{ text: "クリスティーナ・ロセッティ" }], en: "Christina Rossetti" },
    work: { ja: [{ text: "シング・ソング" }], en: "Sing-Song" },
    era: { ja: [{ text: "19" }, { text: "世紀", reading: "せいき" }], en: "19th century" },
    record: { locator: "Who has seen the wind?", edition: `${GUTENBERG} eBook #76703 (Macmillan, 1893)`, checkedOn: CHECKED, rights: "Author died 1894; first published 1872. Public domain in Japan and the US (ADR-003 5.4).", translator: TRANSLATOR },
  },
  {
    id: "nature-attentive-eye",
    original: { language: "en", text: "To the attentive eye, each moment of the year has its own beauty, and in the same field, it beholds, every hour, a picture which was never seen before, and which shall never be seen again." },
    translation: [{ text: "注意", reading: "ちゅうい" }, { text: "深", reading: "ぶか" }, { text: "い" }, { text: "目", reading: "め" }, { text: "には、" }, { text: "一年", reading: "いちねん" }, { text: "のどの" }, { text: "瞬間", reading: "しゅんかん" }, { text: "にも、その" }, { text: "瞬間", reading: "しゅんかん" }, { text: "だけの" }, { text: "美", reading: "うつく" }, { text: "しさがある。" }, { text: "同", reading: "おな" }, { text: "じ" }, { text: "野原", reading: "のはら" }, { text: "にも、その" }, { text: "目", reading: "め" }, { text: "は" }, { text: "刻々", reading: "こっこく" }, { text: "と、これまで" }, { text: "一度", reading: "いちど" }, { text: "も" }, { text: "見", reading: "み" }, { text: "られたことがなく、" }, { text: "二度", reading: "にど" }, { text: "と" }, { text: "見", reading: "み" }, { text: "られることのない" }, { text: "一枚", reading: "いちまい" }, { text: "の" }, { text: "絵", reading: "え" }, { text: "を" }, { text: "見", reading: "み" }, { text: "る。" }],
    author: { ja: [{ text: "ラルフ・ウォルドー・エマソン" }], en: "Ralph Waldo Emerson" },
    work: { ja: [{ text: "自然", reading: "しぜん" }], en: "Nature" },
    era: { ja: [{ text: "19" }, { text: "世紀", reading: "せいき" }], en: "19th century" },
    record: { locator: "III. Beauty", edition: `${GUTENBERG} eBook #29433`, checkedOn: CHECKED, rights: "Author died 1882; first published 1836. Public domain in Japan and the US (ADR-003 5.4).", translator: TRANSLATOR },
  },
];

export function shioriAvailable(entries: readonly ShioriEntry[] = SHIORI_ENTRIES): boolean {
  return entries.length >= SHIORI_MIN_ENTRIES;
}
