import { z } from "zod";
import { LANGUAGES } from "@/shared/posts/api";

/**
 * 言の葉のしおり (ADR-003): words left by people of the past, chosen by the operator.
 * Static data only: no DB, no AI and no translation at request time. An entry is added only
 * after the user has checked the source, the translation and the rights basis (ADR-003 5.2–5.5).
 */
const text = z.string().trim().min(1);
const localized = z.strictObject({ ja: text, en: text });

export const shioriEntrySchema = z.strictObject({
  /** Stable, URL-safe id used by the "another" link. */
  id: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  /** The words as written, in Japanese or English only (ADR-003 4.4). */
  original: z.strictObject({ language: z.enum(LANGUAGES), text }),
  /** The words in the other UI language, checked against the original. */
  translation: text,
  author: localized,
  work: localized,
  /** A historical period, not a timestamp: ja the era name, en the era and century. */
  era: localized,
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
});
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
    original: { language: "ja", text: "行く川のながれは絶えずして、しかも本の水にあらず。よどみに浮ぶうたかたは、かつ消えかつ結びて久しくとゞまることなし。" },
    translation: "The flowing river never stops, and yet its water is never the same water. The foam that floats on its still pools vanishes and forms again, and never stays for long.",
    author: { ja: "鴨長明", en: "Kamo no Chōmei" },
    work: { ja: "方丈記", en: "Hōjōki" },
    era: { ja: "鎌倉時代", en: "Kamakura period, 13th century" },
    record: { locator: "冒頭", edition: `${AOZORA} 図書カード975（底本：國文大觀 日記草子部、明文社）`, checkedOn: CHECKED, rights: "Author died 1216; written 1212. Public domain in Japan and the US (ADR-003 5.4).", translator: TRANSLATOR },
  },
  {
    id: "hosomichi-tsukihi",
    original: { language: "ja", text: "月日は百代の過客にして、行かふ年も又旅人也。" },
    translation: "The months and days are travelers of a hundred ages, and the years that come and go are travelers too.",
    author: { ja: "松尾芭蕉", en: "Matsuo Bashō" },
    work: { ja: "おくのほそ道", en: "Oku no Hosomichi" },
    era: { ja: "江戸時代", en: "Edo period, 17th century" },
    record: { locator: "冒頭", edition: `${AOZORA} 図書カード61619（杉浦正一郎校註、本文は素龍清書本。底本：芭蕉 おくのほそ道、岩波版ほるぷ図書館文庫。親本：岩波文庫 1957）`, checkedOn: CHECKED, rights: "Author died 1694; first printed 1702. Public domain in Japan and the US (ADR-003 5.4).", translator: TRANSLATOR },
  },
  {
    id: "hosomichi-shizukasa",
    original: { language: "ja", text: "閑さや岩にしみ入蝉の聲" },
    translation: "Stillness:\ninto the rocks it seeps,\nthe cicada's voice",
    author: { ja: "松尾芭蕉", en: "Matsuo Bashō" },
    work: { ja: "おくのほそ道", en: "Oku no Hosomichi" },
    era: { ja: "江戸時代", en: "Edo period, 17th century" },
    record: { locator: "立石寺", edition: `${AOZORA} 図書カード61619（杉浦正一郎校註、本文は素龍清書本。底本：芭蕉 おくのほそ道、岩波版ほるぷ図書館文庫。親本：岩波文庫 1957）`, checkedOn: CHECKED, rights: "Author died 1694; first printed 1702. Public domain in Japan and the US (ADR-003 5.4).", translator: TRANSLATOR },
  },
  {
    id: "hosomichi-samidare",
    original: { language: "ja", text: "五月雨をあつめて早し最上川" },
    translation: "Gathering the early summer rains,\nhow swiftly it runs,\nthe Mogami River",
    author: { ja: "松尾芭蕉", en: "Matsuo Bashō" },
    work: { ja: "おくのほそ道", en: "Oku no Hosomichi" },
    era: { ja: "江戸時代", en: "Edo period, 17th century" },
    record: { locator: "最上川", edition: `${AOZORA} 図書カード61619（杉浦正一郎校註、本文は素龍清書本。底本：芭蕉 おくのほそ道、岩波版ほるぷ図書館文庫。親本：岩波文庫 1957）`, checkedOn: CHECKED, rights: "Author died 1694; first printed 1702. Public domain in Japan and the US (ADR-003 5.4).", translator: TRANSLATOR },
  },
  {
    id: "hosomichi-araumi",
    original: { language: "ja", text: "荒海や佐渡によこたふ天河" },
    translation: "A rough sea,\nstretching toward Sado Island,\nthe Milky Way",
    author: { ja: "松尾芭蕉", en: "Matsuo Bashō" },
    work: { ja: "おくのほそ道", en: "Oku no Hosomichi" },
    era: { ja: "江戸時代", en: "Edo period, 17th century" },
    record: { locator: "越後路", edition: `${AOZORA} 図書カード61619（杉浦正一郎校註、本文は素龍清書本。底本：芭蕉 おくのほそ道、岩波版ほるぷ図書館文庫。親本：岩波文庫 1957）`, checkedOn: CHECKED, rights: "Author died 1694; first printed 1702. Public domain in Japan and the US (ADR-003 5.4).", translator: TRANSLATOR },
  },
  {
    id: "ichiaku-shibutami",
    original: { language: "ja", text: "かにかくに渋民村は恋しかり\nおもひでの山\nおもひでの川" },
    translation: "One way or another,\nI long for Shibutami village,\nthe mountain of memory,\nthe river of memory",
    author: { ja: "石川啄木", en: "Ishikawa Takuboku" },
    work: { ja: "一握の砂", en: "A Handful of Sand" },
    era: { ja: "明治時代", en: "Meiji period, early 20th century" },
    record: { locator: "煙 二", edition: `${AOZORA} 図書カード816（底本：日本文学全集12、集英社。親本：一握の砂、東雲堂書店）`, checkedOn: CHECKED, rights: "Author died 1912; first published 1910. Public domain in Japan and the US (ADR-003 5.4).", translator: TRANSLATOR },
  },
  {
    id: "kusamakura-haru",
    original: { language: "ja", text: "春は眠くなる。猫は鼠を捕る事を忘れ、人間は借金のある事を忘れる。" },
    translation: "In spring one grows sleepy. The cat forgets to catch mice, and people forget that they owe money.",
    author: { ja: "夏目漱石", en: "Natsume Sōseki" },
    work: { ja: "草枕", en: "Kusamakura" },
    era: { ja: "明治時代", en: "Meiji period, early 20th century" },
    record: { locator: "一", edition: `${AOZORA} 図書カード776（底本：夏目漱石全集3、ちくま文庫）`, checkedOn: CHECKED, rights: "Author died 1916; first published 1906 (新小説). Public domain in Japan and the US (ADR-003 5.4).", translator: TRANSLATOR },
  },
  {
    id: "ichiaku-furusato",
    original: { language: "ja", text: "ふるさとの訛なつかし\n停車場の人ごみの中に\nそを聴きにゆく" },
    translation: "Missing the accent of home,\nI go into the crowds at the station\nto hear it spoken",
    author: { ja: "石川啄木", en: "Ishikawa Takuboku" },
    work: { ja: "一握の砂", en: "A Handful of Sand" },
    era: { ja: "明治時代", en: "Meiji period, early 20th century" },
    record: { locator: "煙 二", edition: `${AOZORA} 図書カード816（底本：日本文学全集12、集英社。親本：一握の砂、東雲堂書店）`, checkedOn: CHECKED, rights: "Author died 1912; first published 1910. Public domain in Japan and the US (ADR-003 5.4).", translator: TRANSLATOR },
  },
  {
    id: "walden-lake",
    original: { language: "en", text: "A lake is the landscape’s most beautiful and expressive feature. It is earth’s eye; looking into which the beholder measures the depth of his own nature." },
    translation: "湖は、風景のなかでいちばん美しく、表情ゆたかなものだ。それは大地の瞳であり、のぞきこむ人は、自分自身の本性の深さを測る。",
    author: { ja: "ヘンリー・デイヴィッド・ソロー", en: "Henry David Thoreau" },
    work: { ja: "ウォールデン", en: "Walden" },
    era: { ja: "19世紀", en: "19th century" },
    record: { locator: "The Ponds", edition: `${GUTENBERG} eBook #205`, checkedOn: CHECKED, rights: "Author died 1862; first published 1854. Public domain in Japan and the US (ADR-003 5.4).", translator: TRANSLATOR },
  },
  {
    id: "leaves-grass-child",
    original: { language: "en", text: "A child said What is the grass? fetching it to me with full hands;\nHow could I answer the child? I do not know what it is any more than he." },
    translation: "子どもが、草ってなに、と言って、両手いっぱいに草を持ってきた。\nどう答えられただろう。それが何なのか、わたしもその子と同じくらいしか知らない。",
    author: { ja: "ウォルト・ホイットマン", en: "Walt Whitman" },
    work: { ja: "草の葉", en: "Leaves of Grass" },
    era: { ja: "19世紀", en: "19th century" },
    record: { locator: "Song of Myself, 6", edition: `${GUTENBERG} eBook #1322`, checkedOn: CHECKED, rights: "Author died 1892; this edition 1891–92. Public domain in Japan and the US (ADR-003 5.4).", translator: TRANSLATOR },
  },
  {
    id: "endymion-beauty",
    original: { language: "en", text: "A thing of beauty is a joy for ever:\nIts loveliness increases; it will never\nPass into nothingness; but still will keep\nA bower quiet for us, and a sleep\nFull of sweet dreams, and health, and quiet breathing." },
    translation: "美しいものは、いつまでも喜びとなる。\nそのうるわしさは増してゆき、\n決して無に帰することはない。それは変わらず\nわたしたちのために静かな木陰を保ち、\n甘い夢と、健やかさと、静かな息づかいに満ちた眠りを保ってくれる。",
    author: { ja: "ジョン・キーツ", en: "John Keats" },
    work: { ja: "エンディミオン", en: "Endymion" },
    era: { ja: "19世紀", en: "19th century" },
    record: { locator: "Book I, lines 1–5", edition: `${GUTENBERG} eBook #24280`, checkedOn: CHECKED, rights: "Author died 1821; first published 1818. Public domain in Japan and the US (ADR-003 5.4).", translator: TRANSLATOR },
  },
  {
    id: "dickinson-a-day",
    original: { language: "en", text: "I'll tell you how the sun rose, --\nA ribbon at a time.\nThe steeples swam in amethyst,\nThe news like squirrels ran." },
    translation: "日がどんなふうに昇ったか、話しましょう――\nリボンを一本ずつ。\n尖塔は紫水晶の色のなかを泳ぎ、\n知らせはリスのように駆けていった。",
    author: { ja: "エミリー・ディキンソン", en: "Emily Dickinson" },
    work: { ja: "詩集", en: "Poems" },
    era: { ja: "19世紀", en: "19th century" },
    record: { locator: "III. Nature, XXII. A Day", edition: `${GUTENBERG} eBook #12242 (First Series, 1890)`, checkedOn: CHECKED, rights: "Author died 1886; first published 1890. Public domain in Japan and the US (ADR-003 5.4).", translator: TRANSLATOR },
  },
  {
    id: "dickinson-autumn",
    original: { language: "en", text: "The morns are meeker than they were,\nThe nuts are getting brown;\nThe berry's cheek is plumper,\nThe rose is out of town." },
    translation: "朝は前よりおだやかになり\n木の実は茶色くなってゆく\nベリーの頬はふっくらとして\nバラは町を留守にしている",
    author: { ja: "エミリー・ディキンソン", en: "Emily Dickinson" },
    work: { ja: "詩集", en: "Poems" },
    era: { ja: "19世紀", en: "19th century" },
    record: { locator: "III. Nature, XXVIII. Autumn", edition: `${GUTENBERG} eBook #12242 (First Series, 1890)`, checkedOn: CHECKED, rights: "Author died 1886; first published 1890. Public domain in Japan and the US (ADR-003 5.4).", translator: TRANSLATOR },
  },
  {
    id: "singsong-wind",
    original: { language: "en", text: "Who has seen the wind?\nNeither I nor you:\nBut when the leaves hang trembling\nThe wind is passing thro’." },
    translation: "風を見たのはだれでしょう\nわたしもあなたも見ていない\nけれど木の葉がふるえているとき\n風はそこを通っている",
    author: { ja: "クリスティーナ・ロセッティ", en: "Christina Rossetti" },
    work: { ja: "シング・ソング", en: "Sing-Song" },
    era: { ja: "19世紀", en: "19th century" },
    record: { locator: "Who has seen the wind?", edition: `${GUTENBERG} eBook #76703 (Macmillan, 1893)`, checkedOn: CHECKED, rights: "Author died 1894; first published 1872. Public domain in Japan and the US (ADR-003 5.4).", translator: TRANSLATOR },
  },
  {
    id: "nature-attentive-eye",
    original: { language: "en", text: "To the attentive eye, each moment of the year has its own beauty, and in the same field, it beholds, every hour, a picture which was never seen before, and which shall never be seen again." },
    translation: "注意深い目には、一年のどの瞬間にも、その瞬間だけの美しさがある。同じ野原にも、その目は刻々と、これまで一度も見られたことがなく、二度と見られることのない一枚の絵を見る。",
    author: { ja: "ラルフ・ウォルドー・エマソン", en: "Ralph Waldo Emerson" },
    work: { ja: "自然", en: "Nature" },
    era: { ja: "19世紀", en: "19th century" },
    record: { locator: "III. Beauty", edition: `${GUTENBERG} eBook #29433`, checkedOn: CHECKED, rights: "Author died 1882; first published 1836. Public domain in Japan and the US (ADR-003 5.4).", translator: TRANSLATOR },
  },
];

export function shioriAvailable(entries: readonly ShioriEntry[] = SHIORI_ENTRIES): boolean {
  return entries.length >= SHIORI_MIN_ENTRIES;
}
