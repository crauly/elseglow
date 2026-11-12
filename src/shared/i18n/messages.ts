import type { Language } from "@/shared/posts/api";

/**
 * UI text catalog, ja and en only (START HERE v2.0). Every user-facing string lives here.
 * Tone follows AC13: calm and polite, about the content, never about the person.
 */
const ja = {
  feedTitle: "誰かの小さな光",
  feedNext: "次の投稿へ",
  feedEmpty: "まだ読める投稿がありません。また少しあとで来てみてください。",
  feedError: "投稿を読み込めませんでした。通信の状態を確かめて、もう一度お試しください。",
  navFeed: "読む",
  navPost: "書く",
  navMine: "わたしの投稿",
  postTitle: "小さな喜びや気づきを、短い言葉で",
  postPlaceholder: "今日見つけた、ちいさなこと",
  postRemaining: "残り {n} ポイント",
  postOver: "{n} ポイント多いようです。少し短くしてみてください。",
  postBackground: "背景",
  postBackgroundAuto: "おまかせ",
  postSubmit: "送る",
  postSending: "送っています…",
  postSignInRequired: "投稿するにはログインが必要です。",
  postErrorNetwork: "送信できたか確かめられませんでした。文はそのまま残しています。もう一度「送る」を押しても、同じ投稿が二つになることはありません。",
  postErrorInvalid: "この文はまだ送れません。長さや内容を見直してから、もう一度お試しください。",
  postErrorConflict: "前の送信と内容が変わっていました。文はそのまま残しています。もう一度「送る」を押すと、新しい投稿として送ります。",
  postErrorSession: "ログインの期限が切れたようです。文はそのまま残しています。",
  postNew: "新しく書く",
  postPublished: "公開しました。どこかの誰かのもとに届きます。",
  postHeld: "運営が確認します。結果は「わたしの投稿」で確かめられます。",
  postReviewing: "確認しています。少しあとで「わたしの投稿」を見てみてください。",
  postUnfinished: "確認が完了しませんでした。内容に問題があったという意味ではありません。もう一度お試しください。",
  postRetry: "もう一度確認する",
  postCheckStatus: "状態を確かめる",
  postRejectedTitle: "このままでは公開できませんでした",
  postRejectedCertain: "次の基準にあたると判断しました",
  postRejectedPresumed: "次の基準にあたる可能性があると判断しました",
  postRejectedHint: "文はそのまま残しています。書き直してもう一度送るか、判断に納得できない場合は運営に確認を依頼できます。",
  postReviseSubmit: "書き直して送る",
  postAppeal: "運営に確認を依頼する",
  formatIntro: "この場所では、言葉だけで伝えることを大切にしています。次の点を書き直してみてください。",
  format_emoji: "絵文字は使わず、言葉で表してください",
  format_kaomoji: "顔文字は使わず、言葉で表してください",
  format_link: "リンクやメールアドレスは載せられません",
  mineRevise: "書き直す",
  mineTitle: "わたしの投稿",
  mineEmpty: "まだ投稿はありません。",
  mineMore: "さらに表示",
  mineDelete: "削除する",
  mineDeleteConfirm: "この投稿を削除しますか？削除すると元に戻せません。",
  mineDeleteFailed: "削除できませんでした。もう一度お試しください。",
  mineSignInRequired: "自分の投稿を見るにはログインが必要です。",
  status_reviewing: "確認中",
  status_published: "公開中",
  status_rejected: "公開できませんでした",
  status_held: "運営の確認待ち",
  status_unpublished: "公開を停止しました",
  status_deleted: "削除済み",
  languageLabel_ja: "日本語",
  languageLabel_en: "English",
  "background_bg-sakura": "桜の枝と花",
  "background_bg-morning": "朝の柔らかい山並み",
  "background_bg-sunlight": "木漏れ日",
  "background_bg-fresh-green": "新緑",
  "background_bg-blue-sky": "青い空と雲",
  "background_bg-evening": "静かな夕空",
};

type Messages = typeof ja;

const en: Messages = {
  feedTitle: "A small light from someone",
  feedNext: "Next post",
  feedEmpty: "There is nothing to read yet. Please come back a little later.",
  feedError: "Posts could not be loaded. Please check your connection and try again.",
  navFeed: "Read",
  navPost: "Write",
  navMine: "My posts",
  postTitle: "Share a small joy or discovery in a few words",
  postPlaceholder: "Something small you noticed today",
  postRemaining: "{n} points left",
  postOver: "About {n} points too long. Please try making it a little shorter.",
  postBackground: "Background",
  postBackgroundAuto: "Surprise me",
  postSubmit: "Send",
  postSending: "Sending…",
  postSignInRequired: "Please sign in to post.",
  postErrorNetwork: "We could not confirm that it was sent. Your text is still here. Pressing Send again will not create a second post.",
  postErrorInvalid: "This text cannot be sent yet. Please review its length and content and try again.",
  postErrorConflict: "The text changed since the earlier send. Your text is still here. Press Send again to send it as a new post.",
  postErrorSession: "Your sign-in seems to have expired. Your text is still here.",
  postNew: "Write another",
  postPublished: "Published. It will reach someone, somewhere.",
  postHeld: "A moderator will check it. You can see the result in My posts.",
  postReviewing: "It is being checked. Please look at My posts a little later.",
  postUnfinished: "The check did not finish. This does not mean anything is wrong with your text. Please try again.",
  postRetry: "Check again",
  postCheckStatus: "Check the status",
  postRejectedTitle: "This could not be published as it is",
  postRejectedCertain: "We found that it falls under",
  postRejectedPresumed: "We think it may fall under",
  postRejectedHint: "Your text is still here. You can rewrite it and send it again, or ask a moderator to take a look if you disagree.",
  postReviseSubmit: "Send the rewrite",
  postAppeal: "Ask a moderator",
  formatIntro: "Here we share in words only. Please rewrite the following.",
  format_emoji: "Please express it in words instead of emoji",
  format_kaomoji: "Please express it in words instead of emoticons",
  format_link: "Links and e-mail addresses cannot be included",
  mineRevise: "Rewrite",
  mineTitle: "My posts",
  mineEmpty: "No posts yet.",
  mineMore: "Show more",
  mineDelete: "Delete",
  mineDeleteConfirm: "Delete this post? This cannot be undone.",
  mineDeleteFailed: "The post could not be deleted. Please try again.",
  mineSignInRequired: "Please sign in to see your posts.",
  status_reviewing: "Being checked",
  status_published: "Published",
  status_rejected: "Could not be published",
  status_held: "Waiting for a moderator",
  status_unpublished: "Unpublished",
  status_deleted: "Deleted",
  languageLabel_ja: "日本語",
  languageLabel_en: "English",
  "background_bg-sakura": "Cherry blossoms on a branch",
  "background_bg-morning": "Soft morning hills",
  "background_bg-sunlight": "Sunlight through leaves",
  "background_bg-fresh-green": "Fresh green",
  "background_bg-blue-sky": "Blue sky and clouds",
  "background_bg-evening": "Quiet evening sky",
};

export type MessageKey = keyof Messages;
export const MESSAGES: Record<Language, Messages> = { ja, en };

/** Catalog key of a background label; a key exists for each of the 6 ids. */
export const backgroundLabelKey = (id: string) => `background_${id}` as MessageKey;

export function t(locale: Language, key: MessageKey, values: Record<string, string | number> = {}): string {
  return MESSAGES[locale][key].replace(/\{(\w+)\}/g, (_all, name: string) => String(values[name] ?? ""));
}

/** Picks ja or en: an explicit cookie choice first, then the browser's Accept-Language. */
export function resolveLocale(cookieValue: string | undefined, acceptLanguage: string | null): Language {
  if (cookieValue === "ja" || cookieValue === "en") return cookieValue;
  for (const part of (acceptLanguage ?? "").split(",")) {
    const tag = part.trim().split(";")[0]?.toLowerCase() ?? "";
    if (tag.startsWith("ja")) return "ja";
    if (tag.startsWith("en")) return "en";
  }
  return "ja";
}
