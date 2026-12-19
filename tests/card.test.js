// 名刺データの検証（public/lib/card.js）のテスト
import { describe, expect, it } from "vitest";
import {
  MESSAGE_MAX,
  QR_MAX_BYTES,
  RESERVED_X_PATHS,
  countCodePoints,
  formatHandle,
  isProductionPage,
  validateCard,
  validateDisplayName,
  validateMessage,
  validateProductionUrl,
  validateXUsername,
  xProfileUrl,
} from "../public/lib/card.js";

const PROD = "https://hitokoto-meishi.rough-moon-2a09.workers.dev/";

describe("validateXUsername", () => {
  it.each(["motty", "a", "A_b_9", "_", "abcdefghij12345", "@motty", " @motty "])("%s は使える", (id) => {
    expect(validateXUsername(id).ok).toBe(true);
  });

  it("先頭の @ を1つだけ取り除く", () => {
    expect(validateXUsername("@motty").value).toBe("motty");
    expect(validateXUsername("@@motty").ok).toBe(false);
  });

  it.each([
    ["空", ""],
    ["16文字", "abcdefghij123456"],
    ["ハイフン", "mo-tty"],
    ["ドット", "mo.tty"],
    ["スラッシュ", "motty/status"],
    ["全角", "ｍｏｔｔｙ"],
    ["日本語", "もってぃ"],
    ["空白入り", "mo tty"],
    ["クエリ", "motty?x=1"],
    ["@だけ", "@"],
  ])("%s は使えない", (_label, id) => {
    expect(validateXUsername(id).ok).toBe(false);
  });

  it("文字列以外は使えない", () => {
    expect(validateXUsername(undefined).ok).toBe(false);
    expect(validateXUsername(null).ok).toBe(false);
  });

  it.each(["home", "i", "intent", "search", "settings", "login", "share", "explore", "notifications"])(
    "予約パス %s は使えない",
    (id) => {
      expect(validateXUsername(id).ok).toBe(false);
    },
  );

  it("予約パスは大文字小文字を問わず拒否する", () => {
    expect(validateXUsername("HOME").ok).toBe(false);
    expect(validateXUsername("Intent").ok).toBe(false);
    expect(validateXUsername("@I").ok).toBe(false);
    for (const path of RESERVED_X_PATHS) expect(validateXUsername(path.toUpperCase()).ok).toBe(false);
  });

  it("予約パスを含むだけの名前は使える", () => {
    expect(validateXUsername("homer").ok).toBe(true);
    expect(validateXUsername("search_bot").ok).toBe(true);
  });
});

describe("表示用 ID とリンク", () => {
  it("@ を1つ付けて表示し、プロフィール URL は x.com/<ID>", () => {
    expect(formatHandle("motty")).toBe("@motty");
    expect(xProfileUrl("motty")).toBe("https://x.com/motty");
  });
});

describe("表示名・ひとことの長さ", () => {
  it("前後の空白を除いたコードポイント数で数える", () => {
    expect(countCodePoints("  なまえ ")).toBe(3);
    expect(countCodePoints("𠮷野家")).toBe(3); // サロゲートペアも1文字
  });

  it("表示名は1〜14文字", () => {
    expect(validateDisplayName("あ").ok).toBe(true);
    expect(validateDisplayName("あ".repeat(14)).ok).toBe(true);
    expect(validateDisplayName("𠮷".repeat(14)).ok).toBe(true);
    expect(validateDisplayName("あ".repeat(15)).ok).toBe(false);
    expect(validateDisplayName("").ok).toBe(false);
    expect(validateDisplayName("   ").ok).toBe(false);
    expect(validateDisplayName(` ${"あ".repeat(14)} `).value).toBe("あ".repeat(14));
  });

  it("ひとことは1〜80文字", () => {
    expect(MESSAGE_MAX).toBe(80);
    expect(validateMessage("あ").ok).toBe(true);
    expect(validateMessage("あ".repeat(80)).ok).toBe(true);
    expect(validateMessage("𠮷".repeat(80)).ok).toBe(true);
    expect(validateMessage("あ".repeat(81)).ok).toBe(false);
    expect(validateMessage(` ${"あ".repeat(80)} `).ok).toBe(true);
    expect(validateMessage("").ok).toBe(false);
  });

  it.each([
    ["改行", "な\nまえ"],
    ["CR", "な\rまえ"],
    ["タブ", "な\tまえ"],
    ["NUL", "な\u0000まえ"],
    ["行区切り", "な\u2028まえ"],
    ["向きの制御", "な\u202Eまえ"],
  ])("%s を含む値は使えない", (_label, text) => {
    expect(validateDisplayName(text).ok).toBe(false);
    expect(validateMessage(text).ok).toBe(false);
  });

  it("HTML の特殊文字は文字として扱う（画面には textContent で出す）", () => {
    expect(validateDisplayName("<b>&\"'").ok).toBe(true);
  });
});

describe("validateProductionUrl", () => {
  it("本番の workers.dev のルート URL は使える", () => {
    expect(validateProductionUrl(PROD)).toEqual({ ok: true, value: PROD });
  });

  it("独自ドメインのルート URL は使える", () => {
    expect(validateProductionUrl("https://meishi.example.com/").ok).toBe(true);
  });

  it.each([
    ["http", "http://hitokoto-meishi.rough-moon-2a09.workers.dev/"],
    ["末尾の / なし", "https://hitokoto-meishi.rough-moon-2a09.workers.dev"],
    ["作成ページのパス", `${PROD}qr.html`],
    ["クエリ", `${PROD}?ref=qr`],
    ["空のクエリ", `${PROD}?`],
    ["フラグメント", `${PROD}#top`],
    ["ポート", "https://hitokoto-meishi.rough-moon-2a09.workers.dev:8443/"],
    ["認証情報", "https://user:pass@hitokoto-meishi.rough-moon-2a09.workers.dev/"],
    ["localhost", "https://localhost/"],
    ["localhost のポート", "http://localhost:8787/"],
    ["IP アドレス", "https://127.0.0.1/"],
    ["IPv6", "https://[::1]/"],
    ["プレビュー URL（バージョン）", "https://1a2b3c4d-hitokoto-meishi.rough-moon-2a09.workers.dev/"],
    ["プレビュー URL（エイリアス）", "https://pr-12-hitokoto-meishi.rough-moon-2a09.workers.dev/"],
    ["別の Worker", "https://other-app.rough-moon-2a09.workers.dev/"],
    ["山括弧の例示", "https://hitokoto-meishi.<アカウントのサブドメイン>.workers.dev/"],
    ["短縮 URL", "https://bit.ly/"],
    ["大文字（正規化前）", "https://Hitokoto-Meishi.rough-moon-2a09.workers.dev/"],
    ["空", ""],
    ["javascript:", "javascript:alert(1)"],
  ])("%s は使えない", (_label, url) => {
    expect(validateProductionUrl(url).ok).toBe(false);
  });

  it(`${QR_MAX_BYTES}バイトを超える URL は切り詰めずに拒否する`, () => {
    const host = (n) => `https://${"a".repeat(n - "https://".length - ".com/".length)}.com/`;
    expect(host(QR_MAX_BYTES)).toHaveLength(QR_MAX_BYTES);
    expect(validateProductionUrl(host(QR_MAX_BYTES)).ok).toBe(true);
    expect(validateProductionUrl(host(QR_MAX_BYTES + 1)).ok).toBe(false);
  });
});

describe("isProductionPage", () => {
  it("本番のオリジンで開いたときだけ true", () => {
    expect(isProductionPage(`${PROD}qr.html`, PROD)).toBe(true);
    expect(isProductionPage(`${PROD}qr`, PROD)).toBe(true);
    expect(isProductionPage(`${PROD}qr?x=1#a`, PROD)).toBe(true);
  });

  it.each([
    "https://1a2b3c4d-hitokoto-meishi.rough-moon-2a09.workers.dev/qr.html",
    "http://localhost:8787/qr.html",
    "http://hitokoto-meishi.rough-moon-2a09.workers.dev/qr.html",
    "https://meishi.example.com/qr.html",
  ])("%s はプレビュー扱い", (page) => {
    expect(isProductionPage(page, PROD)).toBe(false);
  });
});

describe("validateCard", () => {
  const base = {
    name: "なまえ",
    handle: "@motty",
    message: "ここにひとことが入ります",
    link: "https://x.com/motty",
    productionUrl: PROD,
  };

  it("正しい名刺は QR 用の値にまとまる", () => {
    expect(validateCard(base)).toEqual({
      ok: true,
      card: {
        name: "なまえ",
        message: "ここにひとことが入ります",
        username: "motty",
        handle: "@motty",
        profileUrl: "https://x.com/motty",
        productionUrl: PROD,
      },
    });
  });

  it.each([
    ["リンクの ID が違う", { link: "https://x.com/someone" }],
    ["リンクが twitter.com", { link: "https://twitter.com/motty" }],
    ["リンクが http", { link: "http://x.com/motty" }],
    ["リンクに余分なパス", { link: "https://x.com/motty/" }],
    ["リンクにクエリ", { link: "https://x.com/motty?s=1" }],
    ["リンクがない", { link: null }],
    ["大文字小文字の違い", { link: "https://x.com/Motty" }],
    ["@ がない", { handle: "motty" }],
    ["@ が2つ", { handle: "@@motty" }],
    ["予約パス", { handle: "@home", link: "https://x.com/home" }],
    ["表示名が長い", { name: "あ".repeat(15) }],
    ["ひとことが長い", { message: "あ".repeat(81) }],
    ["ひとことに改行", { message: "一行目\n二行目" }],
    ["項目がない（中に要素が入っていた）", { name: null }],
    ["本番 URL がプレビュー", { productionUrl: "https://abc-hitokoto-meishi.rough-moon-2a09.workers.dev/" }],
    ["本番 URL がない", { productionUrl: null }],
  ])("%s ときは画像を作らない", (_label, patch) => {
    const result = validateCard({ ...base, ...patch });
    expect(result.ok).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
  });

  it("引数がなくても例外にしない", () => {
    expect(validateCard(undefined).ok).toBe(false);
  });
});
