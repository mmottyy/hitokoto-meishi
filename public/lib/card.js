// 名刺データの検証・URL への埋め込み・端末への保存・vCard。画面（DOM）の操作はせず、tests/ でテストします。
// 名刺の中身はサーバーにもリポジトリにも置かず、URL の # 以降（サーバーには送られない）と、持ち主の端末の localStorage にだけ置きます。

export const NAME_MIN = 1;
export const NAME_MAX = 14;
export const MESSAGE_MAX = 60;
export const PAYLOAD_VERSION = 1;
export const STORAGE_KEY = "hitokoto-meishi:card:v1";
/** # 以降の名刺データの長さの上限（最長の入力でも収まる長さに余裕を持たせた値） */
export const MAX_ENCODED_LENGTH = 1024;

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

/** 前後の空白を除いた文字列の、Unicode コードポイント数 */
export function countCodePoints(text) {
  return [...String(text).trim()].length;
}

function validateText(raw, label, min, max) {
  if (typeof raw !== "string") return { ok: false, error: `${label}がありません` };
  const value = raw.trim();
  if (FORBIDDEN_CHARS_RE.test(value)) return { ok: false, error: `${label}に改行や制御文字は使えません` };
  const length = countCodePoints(value);
  if (length < min || length > max) {
    const range = min === 0 ? `${max}文字以内` : `${min}〜${max}文字`;
    return { ok: false, error: `${label}は${range}にしてください（現在${length}文字）` };
  }
  return { ok: true, value };
}

/** 表示名：1〜14文字 */
export function validateDisplayName(raw) {
  return validateText(raw, "表示名", NAME_MIN, NAME_MAX);
}

/** ひとこと：0〜60文字（空でもよい） */
export function validateMessage(raw) {
  return validateText(raw ?? "", "ひとこと", 0, MESSAGE_MAX);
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

/**
 * 名刺の3項目をまとめて検証する。入力フォーム・URL・端末の保存のどこから来た値にも使う。
 * 戻り値は { ok: true, card: { name, message, username } } か { ok: false, errors: { name?, message?, username? } }
 */
export function validateCard(raw) {
  const name = validateDisplayName(raw?.name);
  const message = validateMessage(raw?.message);
  const username = validateXUsername(raw?.username);
  const errors = {};
  if (!name.ok) errors.name = name.error;
  if (!message.ok) errors.message = message.error;
  if (!username.ok) errors.username = username.error;
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, card: { name: name.value, message: message.value, username: username.value } };
}

/** 画面に出す @ユーザー名（@ は1つだけ） */
export function formatHandle(username) {
  return `@${username}`;
}

/** X のプロフィール URL（リンク先はこれだけ） */
export function xProfileUrl(username) {
  return `https://x.com/${username}`;
}

// --- URL への埋め込み（UTF-8 の JSON を URL セーフな base64 に） ---

function bytesToBase64Url(bytes) {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBytes(text) {
  const b64 = text.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}

/** 検証済みの名刺を、URL の # に入れる文字列にする */
export function encodeCard(card) {
  const checked = validateCard(card);
  if (!checked.ok) throw new Error("名刺の内容が正しくありません");
  const { name, message, username } = checked.card;
  const json = JSON.stringify({ v: PAYLOAD_VERSION, n: name, m: message, x: username });
  return bytesToBase64Url(new TextEncoder().encode(json));
}

/**
 * # から取り出した文字列を名刺に戻す。形式・文字コード・JSON・各項目の制限のどれかが不正なら ok: false。
 * 例外は投げない。
 */
export function decodeCard(encoded) {
  const fail = { ok: false };
  if (typeof encoded !== "string" || encoded.length === 0 || encoded.length > MAX_ENCODED_LENGTH) return fail;
  if (!/^[A-Za-z0-9_-]+$/.test(encoded) || encoded.length % 4 === 1) return fail;
  let data;
  try {
    const json = new TextDecoder("utf-8", { fatal: true }).decode(base64UrlToBytes(encoded));
    data = JSON.parse(json);
  } catch {
    return fail;
  }
  if (data === null || typeof data !== "object" || Array.isArray(data)) return fail;
  if (data.v !== PAYLOAD_VERSION) return fail;
  const allowed = new Set(["v", "n", "m", "x"]);
  if (Object.keys(data).some((key) => !allowed.has(key))) return fail;
  if (typeof data.n !== "string" || typeof data.m !== "string" || typeof data.x !== "string") return fail;
  // URL の値は前後の空白も含めてそのまま検証する（作るときは前後の空白を除いてから入れている）
  if (data.n !== data.n.trim() || data.m !== data.m.trim() || data.x !== data.x.trim()) return fail;
  if (data.x.startsWith("@")) return fail;
  const checked = validateCard({ name: data.n, message: data.m, username: data.x });
  return checked.ok ? { ok: true, card: checked.card } : fail;
}

/**
 * location.hash を読み分ける。
 * - { kind: "none" }：名刺の指定なし（持ち主の画面か初回設定）
 * - { kind: "card", card }：受け取った名刺
 * - { kind: "invalid" }：#c= はあるが読み込めない
 */
export function parseHash(hash) {
  const raw = typeof hash === "string" ? hash.replace(/^#/, "") : "";
  if (raw === "") return { kind: "none" };
  const params = new URLSearchParams(raw);
  if (!params.has("c")) return { kind: "none" };
  const decoded = decodeCard(params.get("c"));
  return decoded.ok ? { kind: "card", card: decoded.card } : { kind: "invalid" };
}

/** 名刺ページの URL（QR に入れる URL）。origin のルートに #c=... を付ける */
export function buildCardUrl(origin, card) {
  const base = new URL("/", origin);
  return `${base.origin}/#c=${encodeCard(card)}`;
}

/** PR のプレビュー URL や手元の URL など、配る QR に向かないホストか */
export function isTemporaryHost(hostname) {
  const host = String(hostname).toLowerCase();
  if (host === "localhost" || host.endsWith(".localhost") || host === "127.0.0.1" || host === "[::1]") return true;
  // Workers のプレビュー：<バージョンID 8桁>-<Worker名>.<サブドメイン>.workers.dev
  return /^[0-9a-f]{8}-[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/.test(host);
}

// --- 端末への保存（localStorage）。読み書きは例外で止めない ---

/** storage（localStorage など）に名刺を保存・読み込みする。壊れた値や使えない storage は「保存なし」として扱う */
export function createCardStore(storage) {
  return {
    load() {
      try {
        const raw = storage?.getItem(STORAGE_KEY);
        if (!raw) return null;
        const data = JSON.parse(raw);
        const checked = validateCard(data);
        return checked.ok ? checked.card : null;
      } catch {
        return null;
      }
    },
    save(card) {
      const checked = validateCard(card);
      if (!checked.ok) return false;
      try {
        storage.setItem(STORAGE_KEY, JSON.stringify(checked.card));
        return true;
      } catch {
        return false;
      }
    },
    clear() {
      try {
        storage.removeItem(STORAGE_KEY);
        return true;
      } catch {
        return false;
      }
    },
  };
}

/** 2つの名刺が同じ内容か */
export function sameCard(a, b) {
  return Boolean(a && b) && a.name === b.name && a.message === b.message && a.username === b.username;
}

// --- vCard（連絡先に保存） ---

function escapeVcard(text) {
  return String(text).replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");
}

/** 1行を UTF-8 で 75 バイトごとに折り返す（続きの行は空白1つで始める） */
function foldLine(line) {
  const encoder = new TextEncoder();
  const parts = [];
  let current = "";
  let bytes = 0;
  for (const ch of line) {
    const size = encoder.encode(ch).length;
    const limit = parts.length === 0 ? 75 : 74; // 続きの行は先頭の空白の分だけ短くする
    if (bytes + size > limit) {
      parts.push(current);
      current = "";
      bytes = 0;
    }
    current += ch;
    bytes += size;
  }
  parts.push(current);
  return parts.join("\r\n ");
}

/**
 * 連絡先に保存する vCard 3.0 を作る。入れるのは表示名・ひとこと（NOTE）・名刺ページの URL・X の URL だけ。
 */
export function buildVcard(card, cardUrl) {
  const checked = validateCard(card);
  if (!checked.ok) throw new Error("名刺の内容が正しくありません");
  const { name, message, username } = checked.card;
  const lines = ["BEGIN:VCARD", "VERSION:3.0", `FN:${escapeVcard(name)}`, `N:${escapeVcard(name)};;;;`];
  if (message) lines.push(`NOTE:${escapeVcard(message)}`);
  if (/[\s,;]/.test(cardUrl)) throw new Error("名刺ページの URL が正しくありません");
  lines.push(`URL:${cardUrl}`, `URL:${xProfileUrl(username)}`, "END:VCARD");
  return `${lines.map(foldLine).join("\r\n")}\r\n`;
}

/** 保存するファイル名 */
export function vcardFileName(username) {
  return `meishi-${username}.vcf`;
}
