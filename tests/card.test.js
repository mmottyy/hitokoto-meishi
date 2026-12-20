// 名刺データ（public/lib/card.js）のテスト：入力の検証、URL へのエンコード・デコード、端末への保存、vCard
import { describe, expect, it } from "vitest";
import {
  MAX_ENCODED_LENGTH,
  MESSAGE_MAX,
  NAME_MAX,
  RESERVED_X_PATHS,
  STORAGE_KEY,
  buildCardUrl,
  buildVcard,
  countCodePoints,
  createCardStore,
  decodeCard,
  encodeCard,
  formatHandle,
  isTemporaryHost,
  parseHash,
  sameCard,
  validateCard,
  validateDisplayName,
  validateMessage,
  validateXUsername,
  vcardFileName,
  xProfileUrl,
} from "../public/lib/card.js";

const ORIGIN = "https://hitokoto-meishi.rough-moon-2a09.workers.dev";
const sample = { name: "船酔い", message: "AI系の勉強会によく参加しています。", username: "example_01" };
const longest = { name: "😀".repeat(14), message: "🍣".repeat(60), username: "a".repeat(15) };

/** テスト用：任意の値を # 用の文字列にする（不正な値を作るため、検証を通さない） */
function rawEncode(value) {
  const json = typeof value === "string" ? value : JSON.stringify(value);
  return Buffer.from(json, "utf8").toString("base64url");
}

describe("validateDisplayName（1〜14文字）", () => {
  it("前後の空白を除いたコードポイント数で数える", () => {
    expect(countCodePoints("  船酔い ")).toBe(3);
    expect(countCodePoints("𠮷野家")).toBe(3);
    expect(countCodePoints("😀😀")).toBe(2);
  });

  it("上限ちょうどまで使える", () => {
    expect(NAME_MAX).toBe(14);
    expect(validateDisplayName("あ").ok).toBe(true);
    expect(validateDisplayName("あ".repeat(14)).ok).toBe(true);
    expect(validateDisplayName("😀".repeat(14)).ok).toBe(true);
    expect(validateDisplayName(` ${"あ".repeat(14)} `).value).toBe("あ".repeat(14));
  });

  it("空・15文字以上・文字列以外は使えない", () => {
    expect(validateDisplayName("").ok).toBe(false);
    expect(validateDisplayName("   ").ok).toBe(false);
    expect(validateDisplayName("あ".repeat(15)).ok).toBe(false);
    expect(validateDisplayName("😀".repeat(15)).ok).toBe(false);
    expect(validateDisplayName(undefined).ok).toBe(false);
    expect(validateDisplayName(14).ok).toBe(false);
  });
});

describe("validateMessage（0〜60文字）", () => {
  it("空でもよい", () => {
    expect(validateMessage("").ok).toBe(true);
    expect(validateMessage("   ").value).toBe("");
    expect(validateMessage(undefined).value).toBe("");
  });

  it("上限ちょうどまで使え、61文字は使えない", () => {
    expect(MESSAGE_MAX).toBe(60);
    expect(validateMessage("あ".repeat(60)).ok).toBe(true);
    expect(validateMessage("🍣".repeat(60)).ok).toBe(true);
    expect(validateMessage("あ".repeat(61)).ok).toBe(false);
  });

  it.each([
    ["改行", "一行目\n二行目"],
    ["CR", "a\rb"],
    ["タブ", "a\tb"],
    ["NUL", "a\u0000b"],
    ["行区切り", "a\u2028b"],
    ["向きの制御", "a\u202Eb"],
  ])("%s は使えない", (_label, text) => {
    expect(validateMessage(text).ok).toBe(false);
    expect(validateDisplayName(text).ok).toBe(false);
  });

  it("HTML の特殊文字は文字として扱う（画面には textContent で出す）", () => {
    expect(validateMessage("<script>alert(1)</script>").ok).toBe(true);
  });
});

describe("validateXUsername", () => {
  it.each(["motty", "a", "A_b_9", "_", "abcdefghij12345", "@example", " @example "])("%s は使える", (id) => {
    expect(validateXUsername(id).ok).toBe(true);
  });

  it("先頭の @ を1つだけ取り除く", () => {
    expect(validateXUsername("@example").value).toBe("example");
    expect(validateXUsername("@@example").ok).toBe(false);
  });

  it.each(["", "abcdefghij123456", "mo-tty", "mo.tty", "a/b", "ｍｏｔｔｙ", "もってぃ", "a b", "a?b", "@", "a%2Fb"])(
    "%s は使えない",
    (id) => {
      expect(validateXUsername(id).ok).toBe(false);
    },
  );

  it("予約パスは大文字小文字を問わず拒否する", () => {
    for (const path of RESERVED_X_PATHS) {
      expect(validateXUsername(path).ok).toBe(false);
      expect(validateXUsername(path.toUpperCase()).ok).toBe(false);
    }
    expect(validateXUsername("homer").ok).toBe(true);
  });
});

describe("validateCard", () => {
  it("3項目をまとめて検証し、整えた値を返す", () => {
    expect(validateCard({ name: " 船酔い ", message: "", username: "@example" })).toEqual({
      ok: true,
      card: { name: "船酔い", message: "", username: "example" },
    });
  });

  it("不正な項目ごとにエラーを返す", () => {
    const result = validateCard({ name: "", message: "あ".repeat(61), username: "home" });
    expect(result.ok).toBe(false);
    expect(Object.keys(result.errors).sort()).toEqual(["message", "name", "username"]);
  });

  it("引数がなくても例外にしない", () => {
    expect(validateCard(undefined).ok).toBe(false);
    expect(validateCard(null).ok).toBe(false);
  });
});

describe("表示用 ID とリンク", () => {
  it("@ を1つ付けて表示し、リンク先は https://x.com/<ID> だけ", () => {
    expect(formatHandle("example")).toBe("@example");
    expect(xProfileUrl("example")).toBe("https://x.com/example");
  });
});

describe("encodeCard / decodeCard", () => {
  it.each([
    ["日本語", sample],
    ["絵文字・上限ちょうど", longest],
    ["ひとことなし", { name: "A", message: "", username: "a" }],
    ["HTML の特殊文字", { name: "<b>&\"'", message: "</p><img src=x>", username: "x_y" }],
    ["サロゲートペア", { name: "𠮷野家", message: "👨‍👩‍👧 家族", username: "Z9" }],
  ])("%s を往復できる", (_label, card) => {
    const encoded = encodeCard(card);
    expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/); // URL セーフ・パディングなし
    expect(decodeCard(encoded)).toEqual({ ok: true, card: validateCard(card).card });
  });

  it("最長の入力でも上限の長さに収まる", () => {
    expect(encodeCard(longest).length).toBeLessThanOrEqual(MAX_ENCODED_LENGTH);
  });

  it("不正な名刺はエンコードしない", () => {
    expect(() => encodeCard({ name: "", message: "", username: "a" })).toThrow();
  });

  it.each([
    ["空", ""],
    ["base64 以外の文字", "abc+def/"],
    ["パディング付き", `${rawEncode({ v: 1, n: "a", m: "", x: "a" })}==`],
    ["長さが不正", "a"],
    ["長すぎる", "A".repeat(MAX_ENCODED_LENGTH + 1)],
    ["UTF-8 として不正", Buffer.from([0xff, 0xfe, 0xfd]).toString("base64url")],
    ["JSON でない", rawEncode("not json")],
    ["配列", rawEncode([1, 2, 3])],
    ["null", rawEncode("null")],
    ["版が違う", rawEncode({ v: 2, n: "a", m: "", x: "a" })],
    ["版がない", rawEncode({ n: "a", m: "", x: "a" })],
    ["余計な項目", rawEncode({ v: 1, n: "a", m: "", x: "a", u: "https://evil.example/" })],
    ["項目が足りない", rawEncode({ v: 1, n: "a", x: "a" })],
    ["型が違う", rawEncode({ v: 1, n: 1, m: "", x: "a" })],
    ["表示名が空", rawEncode({ v: 1, n: "", m: "", x: "a" })],
    ["表示名が15文字", rawEncode({ v: 1, n: "あ".repeat(15), m: "", x: "a" })],
    ["ひとことが61文字", rawEncode({ v: 1, n: "a", m: "あ".repeat(61), x: "a" })],
    ["ひとことに改行", rawEncode({ v: 1, n: "a", m: "a\nb", x: "a" })],
    ["前後の空白", rawEncode({ v: 1, n: " a", m: "", x: "a" })],
    ["予約パス", rawEncode({ v: 1, n: "a", m: "", x: "intent" })],
    ["ユーザー名に @", rawEncode({ v: 1, n: "a", m: "", x: "@a" })],
    ["ユーザー名に URL", rawEncode({ v: 1, n: "a", m: "", x: "evil.example/x" })],
    ["文字列以外", undefined],
  ])("%s は読み込まない", (_label, encoded) => {
    expect(decodeCard(encoded)).toEqual({ ok: false });
  });
});

describe("parseHash", () => {
  const encoded = encodeCard(sample);

  it("#c= に名刺があれば受け取った名刺", () => {
    expect(parseHash(`#c=${encoded}`)).toEqual({ kind: "card", card: sample });
    expect(parseHash(`c=${encoded}`)).toEqual({ kind: "card", card: sample });
  });

  it("# がない・空・c= がないときは名刺の指定なし", () => {
    expect(parseHash("")).toEqual({ kind: "none" });
    expect(parseHash("#")).toEqual({ kind: "none" });
    expect(parseHash("#top")).toEqual({ kind: "none" });
    expect(parseHash(undefined)).toEqual({ kind: "none" });
  });

  it("#c= があるが読み込めないときは invalid", () => {
    expect(parseHash("#c=")).toEqual({ kind: "invalid" });
    expect(parseHash("#c=%%%")).toEqual({ kind: "invalid" });
    expect(parseHash(`#c=${encoded.slice(0, -5)}`)).toEqual({ kind: "invalid" });
  });
});

describe("buildCardUrl", () => {
  it("開いているオリジンのルートに #c= を付ける（パスやクエリは含めない）", () => {
    const url = buildCardUrl(`${ORIGIN}/some/path?x=1`, sample);
    expect(url).toBe(`${ORIGIN}/#c=${encodeCard(sample)}`);
    expect(parseHash(new URL(url).hash)).toEqual({ kind: "card", card: sample });
  });

  it("名刺の中身は # 以降にだけ入る（サーバーに送られる部分には入らない）", () => {
    const url = new URL(buildCardUrl(ORIGIN, sample));
    expect(url.pathname).toBe("/");
    expect(url.search).toBe("");
  });
});

describe("isTemporaryHost", () => {
  it.each(["localhost", "127.0.0.1", "738dc2b4-hitokoto-meishi.rough-moon-2a09.workers.dev"])("%s は確認用", (h) => {
    expect(isTemporaryHost(h)).toBe(true);
  });

  it.each(["hitokoto-meishi.rough-moon-2a09.workers.dev", "meishi.example.com"])("%s は本番として扱う", (h) => {
    expect(isTemporaryHost(h)).toBe(false);
  });
});

describe("createCardStore（localStorage）", () => {
  function memoryStorage() {
    const map = new Map();
    return {
      getItem: (k) => (map.has(k) ? map.get(k) : null),
      setItem: (k, v) => map.set(k, String(v)),
      removeItem: (k) => map.delete(k),
      map,
    };
  }
  const throwing = {
    getItem() {
      throw new Error("SecurityError");
    },
    setItem() {
      throw new Error("QuotaExceededError");
    },
    removeItem() {
      throw new Error("SecurityError");
    },
  };

  it("保存して読み込める（キーは版付き）", () => {
    const storage = memoryStorage();
    const store = createCardStore(storage);
    expect(store.load()).toBeNull();
    expect(store.save(sample)).toBe(true);
    expect(STORAGE_KEY).toMatch(/:v1$/);
    expect(storage.map.has(STORAGE_KEY)).toBe(true);
    expect(store.load()).toEqual(sample);
    expect(store.clear()).toBe(true);
    expect(store.load()).toBeNull();
  });

  it("壊れた値・不正な値は「保存なし」として扱う", () => {
    const storage = memoryStorage();
    const store = createCardStore(storage);
    storage.setItem(STORAGE_KEY, "{broken");
    expect(store.load()).toBeNull();
    storage.setItem(STORAGE_KEY, JSON.stringify({ name: "", message: "", username: "a" }));
    expect(store.load()).toBeNull();
    storage.setItem(STORAGE_KEY, "null");
    expect(store.load()).toBeNull();
  });

  it("不正な名刺は保存しない", () => {
    const store = createCardStore(memoryStorage());
    expect(store.save({ name: "a", message: "", username: "home" })).toBe(false);
  });

  it("storage が例外を投げても止まらない", () => {
    const store = createCardStore(throwing);
    expect(store.load()).toBeNull();
    expect(store.save(sample)).toBe(false);
    expect(store.clear()).toBe(false);
  });

  it("storage がなくても止まらない", () => {
    const store = createCardStore(null);
    expect(store.load()).toBeNull();
    expect(store.save(sample)).toBe(false);
  });
});

describe("sameCard", () => {
  it("3項目が同じなら true", () => {
    expect(sameCard(sample, { ...sample })).toBe(true);
    expect(sameCard(sample, { ...sample, message: "" })).toBe(false);
    expect(sameCard(null, sample)).toBe(false);
  });
});

describe("buildVcard", () => {
  const url = buildCardUrl(ORIGIN, sample);
  const vcard = buildVcard(sample, url);
  const unfolded = vcard.replace(/\r\n /g, "");

  it("表示名・ひとこと・名刺ページの URL・X の URL だけを入れる", () => {
    const lines = unfolded.trimEnd().split("\r\n");
    expect(lines).toEqual([
      "BEGIN:VCARD",
      "VERSION:3.0",
      "FN:船酔い",
      "N:船酔い;;;;",
      "NOTE:AI系の勉強会によく参加しています。",
      `URL:${url}`,
      "URL:https://x.com/example_01",
      "END:VCARD",
    ]);
  });

  it("行末は CRLF で、1行は 75 バイト以内に折り返す", () => {
    expect(vcard.endsWith("\r\n")).toBe(true);
    expect(vcard.replace(/\r\n/g, "")).not.toMatch(/[\r\n]/);
    for (const line of vcard.split("\r\n")) expect(Buffer.byteLength(line, "utf8")).toBeLessThanOrEqual(75);
  });

  it("折り返しで絵文字を分割しない", () => {
    const v = buildVcard(longest, buildCardUrl(ORIGIN, longest));
    for (const line of v.split("\r\n")) expect(line).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/);
    expect(v.replace(/\r\n /g, "")).toContain(`NOTE:${"🍣".repeat(60)}`);
  });

  it("vCard の特殊文字をエスケープする", () => {
    const v = buildVcard({ name: "a;b,c\\d", message: "x;y", username: "a" }, url).replace(/\r\n /g, "");
    expect(v).toContain("FN:a\\;b\\,c\\\\d");
    expect(v).toContain("NOTE:x\\;y");
  });

  it("ひとことが空なら NOTE を入れない", () => {
    expect(buildVcard({ ...sample, message: "" }, url)).not.toContain("NOTE:");
  });

  it("電話・メール・住所などの項目は入れない", () => {
    expect(unfolded).not.toMatch(/^(TEL|EMAIL|ADR|PHOTO|ORG)/m);
  });

  it("ファイル名", () => {
    expect(vcardFileName("example_01")).toBe("meishi-example_01.vcf");
  });
});
