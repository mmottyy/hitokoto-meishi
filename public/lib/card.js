// 名刺データの読み取りと検証。画面（DOM）の操作はせず、tests/ でテストします。
// 名刺の内容と本番 URL は public/index.html だけに書きます（qr.html はそれを読み取ります）。

export const NAME_MAX = 14;
export const MESSAGE_MAX = 22;
export const WORKER_NAME = "hitokoto-meishi";
/** QR（バージョン5・誤り訂正M・バイトモード）に入る最大バイト数 */
export const QR_MAX_BYTES = 84;

/** X のユーザー名として取れても、プロフィールではなく X の機能ページになるパス */
export const RESERVED_X_PATHS = Object.freeze([
  "about",
  "account",
  "compose",
  "download",
  "explore",
  "hashtag",
  "help",
  "home",
  "i",
  "intent",
  "jobs",
  "login",
  "logout",
  "messages",
  "notifications",
  "privacy",
  "search",
  "settings",
  "share",
  "signup",
  "tos",
]);

const X_USERNAME_RE = /^[A-Za-z0-9_]{1,15}$/;
// 制御文字・改行（行/段落区切り）・文字の向きを変える制御文字
const FORBIDDEN_CHARS_RE = /[\p{Cc}\p{Zl}\p{Zp}\u202A-\u202E\u2066-\u2069]/u;
const URL_SHORTENERS = ["bit.ly", "buff.ly", "goo.gl", "is.gd", "ow.ly", "t.co", "tinyurl.com", "x.gd"];

/** 前後の空白を除いた文字列の、Unicode コードポイント数 */
export function countCodePoints(text) {
  return [...String(text).trim()].length;
}

function validateText(raw, label, max) {
  if (typeof raw !== "string") return { ok: false, error: `${label}がありません` };
  if (FORBIDDEN_CHARS_RE.test(raw.trim())) return { ok: false, error: `${label}に改行や制御文字は使えません` };
  const value = raw.trim();
  const length = countCodePoints(value);
  if (length < 1 || length > max) return { ok: false, error: `${label}は1〜${max}文字にしてください（現在${length}文字）` };
  return { ok: true, value };
}

/** 表示名：1〜14文字 */
export function validateDisplayName(raw) {
  return validateText(raw, "表示名", NAME_MAX);
}

/** ひとこと：1〜22文字 */
export function validateMessage(raw) {
  return validateText(raw, "ひとこと", MESSAGE_MAX);
}

/** X のユーザー名。先頭の @ は1つだけ取り除き、半角英数字と _ の1〜15文字か、予約パスでないかを確かめる */
export function validateXUsername(raw) {
  if (typeof raw !== "string") return { ok: false, error: "X のユーザー名がありません" };
  const username = raw.trim().replace(/^@/, "");
  if (!X_USERNAME_RE.test(username)) {
    return { ok: false, error: "X のユーザー名は半角英数字と _ の1〜15文字にしてください" };
  }
  if (RESERVED_X_PATHS.includes(username.toLowerCase())) {
    return { ok: false, error: `「${username}」は X の機能ページのため、ユーザー名として使えません` };
  }
  return { ok: true, value: username };
}

/** 画面に出す @ユーザー名（@ は1つだけ） */
export function formatHandle(username) {
  return `@${username}`;
}

/** X のプロフィール URL */
export function xProfileUrl(username) {
  return `https://x.com/${username}`;
}

function utf8Length(text) {
  return new TextEncoder().encode(text).length;
}

/**
 * QR に入れる本番 URL を検証する。
 * HTTPS のルート（/）だけ。クエリ・フラグメント・ポート・認証情報・localhost・IP・短縮 URL・
 * プレビュー URL（workers.dev で本番の Worker 名と完全一致しないもの）は不可。
 */
export function validateProductionUrl(raw, { workerName = WORKER_NAME } = {}) {
  const fail = (error) => ({ ok: false, error });
  if (typeof raw !== "string" || raw === "") return fail("本番 URL がありません");
  if (/[\s<>]/.test(raw)) return fail("本番 URL に空白や山括弧は使えません（例示の文字列のままではありませんか）");
  let url;
  try {
    url = new URL(raw);
  } catch {
    return fail("本番 URL の形式が正しくありません");
  }
  if (url.protocol !== "https:") return fail("本番 URL は https:// で始めてください");
  if (url.username || url.password) return fail("本番 URL に認証情報は含められません");
  if (url.port) return fail("本番 URL にポート番号は含められません");
  if (url.pathname !== "/" || url.search || url.hash || raw.includes("?") || raw.includes("#")) {
    return fail("本番 URL はルート（末尾が / だけ）にしてください。パス・クエリ・フラグメントは含めません");
  }
  if (url.href !== raw) return fail(`本番 URL は正規化した形で書いてください（${url.href}）`);
  const host = url.hostname;
  if (host === "localhost" || host.endsWith(".localhost") || !host.includes(".")) {
    return fail("localhost などのローカル URL は使えません");
  }
  if (/^\d+(?:\.\d+){3}$/.test(host) || host.startsWith("[")) return fail("IP アドレスの URL は使えません");
  if (URL_SHORTENERS.includes(host)) return fail("外部の短縮 URL は使えません");
  if (host.endsWith(".workers.dev")) {
    const re = new RegExp(`^${workerName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\.[a-z0-9-]+\\.workers\\.dev$`);
    if (!re.test(host)) return fail("workers.dev の URL は本番（<Worker名>.<サブドメイン>.workers.dev）だけ使えます");
  }
  const bytes = utf8Length(url.href);
  if (bytes > QR_MAX_BYTES) {
    return fail(`本番 URL が長すぎます（${bytes}バイト。${QR_MAX_BYTES}バイトまで）。短いドメインを用意してください`);
  }
  return { ok: true, value: url.href };
}

/** 開いているページが本番のオリジンかどうか（違えばプレビュー表示） */
export function isProductionPage(pageUrl, productionUrl) {
  try {
    return new URL(pageUrl).origin === new URL(productionUrl).origin;
  } catch {
    return false;
  }
}

/**
 * 名刺 HTML（Document など querySelector を持つもの）から、名刺の項目をそのまま読み取る。
 * 要素がない・中に別の要素が入っている項目は null にする。
 */
export function readCard(doc) {
  const text = (selector) => {
    const el = doc.querySelector(selector);
    if (!el || el.children.length > 0) return null;
    return el.textContent;
  };
  const attr = (selector, name) => doc.querySelector(selector)?.getAttribute(name) ?? null;
  return {
    name: text('[data-meishi="name"]'),
    handle: text('[data-meishi="handle"]'),
    message: text('[data-meishi="message"]'),
    link: attr('a[data-meishi="link"]', "href"),
    productionUrl: attr('link[rel="canonical"]', "href"),
    sample: doc.querySelector("[data-meishi-sample]") !== null,
  };
}

/** readCard の結果を検証し、QR 画像に使う値へまとめる */
export function validateCard(raw) {
  const errors = [];
  const name = validateDisplayName(raw?.name);
  const message = validateMessage(raw?.message);
  if (!name.ok) errors.push(name.error);
  if (!message.ok) errors.push(message.error);

  const handle = typeof raw?.handle === "string" ? raw.handle.trim() : null;
  let username = null;
  if (handle === null || !/^@[^@]/.test(handle)) {
    errors.push("@ユーザー名は @ を1つ付けて書いてください");
  } else {
    const id = validateXUsername(handle);
    if (id.ok) username = id.value;
    else errors.push(id.error);
  }
  if (username !== null && raw?.link !== xProfileUrl(username)) {
    errors.push(`ボタンのリンク先が @ユーザー名と一致しません（${xProfileUrl(username)} にしてください）`);
  }

  const production = validateProductionUrl(raw?.productionUrl);
  if (!production.ok) errors.push(production.error);

  if (errors.length > 0) return { ok: false, errors };
  return {
    ok: true,
    card: {
      name: name.value,
      message: message.value,
      username,
      handle: formatHandle(username),
      profileUrl: xProfileUrl(username),
      productionUrl: production.value,
      sample: Boolean(raw.sample),
    },
  };
}
