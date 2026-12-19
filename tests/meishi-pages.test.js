// 名刺ページ（/）と名刺画像作成ページ（/qr.html）の点検
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseHTML } from "linkedom";
import { describe, expect, it } from "vitest";
import { readCard, validateCard } from "../public/lib/card.js";
import { updateIndexHtml } from "../scripts/build-qr-svg.mjs";
import { decodeSvgQr } from "./helpers/svg-qr.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => readFileSync(join(root, path), "utf8");
const indexHtml = read("public/index.html");
const qrHtml = read("public/qr.html");
const parse = (html) => parseHTML(html).document;

describe("名刺ページ（public/index.html）", () => {
  const doc = parse(indexHtml);

  it("名刺の内容と本番 URL が正しく、ボタンのリンクが @ユーザー名と完全一致する", () => {
    const result = validateCard(readCard(doc));
    expect(result.errors ?? []).toEqual([]);
    expect(result.card.profileUrl).toBe(`https://x.com/${result.card.username}`);
    expect(doc.querySelector('[data-meishi="handle"]').textContent.trim()).toBe(`@${result.card.username}`);
  });

  it("本番 URL は設定どおり", () => {
    expect(readCard(doc).productionUrl).toBe("https://hitokoto-meishi.rough-moon-2a09.workers.dev/");
  });

  it("名刺の内容は本番の値で、「見本」の表示がない", () => {
    const card = validateCard(readCard(doc)).card;
    expect(card.name).toBe("船酔い");
    expect(card.username).toBe("motty");
    expect(card.message).toBe(
      "NoteでAI個人開発日記書いています。AI系の勉強会によく参加していますので、お気軽にお声がけください。",
    );
    expect(indexHtml).not.toMatch(/見本|data-meishi-sample/);
  });

  it("名刺カードの中は、表示名・@ユーザー名・ひとこと・QR の順に並ぶ", () => {
    const card = doc.querySelector("main.card");
    const children = [...card.children].map((el) => el.getAttribute("data-meishi"));
    expect(children).toEqual(["name", "handle", "message", "qr"]);
  });

  it("「Xでつながる」と補足は、名刺カードの外（下）にある", () => {
    const link = doc.querySelector('a[data-meishi="link"]');
    const note = doc.querySelector(".note");
    expect(doc.querySelector("main.card").contains(link)).toBe(false);
    expect(doc.querySelector("main.card").contains(note)).toBe(false);
    expect(indexHtml.indexOf("</main>")).toBeLessThan(indexHtml.indexOf(link.outerHTML));
    expect(indexHtml.indexOf(link.outerHTML)).toBeLessThan(indexHtml.indexOf(note.outerHTML));
    expect(link.textContent.trim()).toBe("Xでつながる");
    expect(note.textContent.trim()).toBe("Xのプロフィールが開きます");
  });

  it("名刺カードは縦型 55:91、広い画面では横型 91:55", () => {
    expect(indexHtml).toMatch(/aspect-ratio:\s*55\s*\/\s*91/);
    expect(indexHtml).toMatch(/@media \(min-width: \d+px\)\s*\{[\s\S]*aspect-ratio:\s*91\s*\/\s*55/);
  });

  it("埋め込みの QR の SVG は、本番 URL から作り直したものと同じ（npm run qr:svg 済み）", () => {
    expect(updateIndexHtml(indexHtml), "npm run qr:svg を実行してください").toBe(indexHtml);
  });

  it("埋め込みの QR の SVG を読み取ると、本番 URL と完全一致する", () => {
    const svg = doc.querySelector('[data-meishi="qr"] svg').outerHTML;
    const decoded = decodeSvgQr(indexHtml.match(/<svg class="qr-code"[\s\S]*?<\/svg>/)[0]);
    expect(decoded.text).toBe(readCard(doc).productionUrl);
    expect(decoded.version).toBe(5);
    expect(svg).toMatch(/role="img"/);
  });

  it("15,000 バイト以内", () => {
    expect(Buffer.byteLength(indexHtml, "utf8")).toBeLessThanOrEqual(15000);
  });

  it("JavaScript を使わない", () => {
    expect(doc.querySelectorAll("script").length).toBe(0);
    expect(indexHtml).not.toMatch(/<script/i);
  });

  it("リンクは X のプロフィールへの1件だけで、同じタブで開く", () => {
    const links = doc.querySelectorAll("a");
    expect(links.length).toBe(1);
    expect(links[0].getAttribute("href")).toMatch(/^https:\/\/x\.com\/[A-Za-z0-9_]{1,15}$/);
    expect(links[0].hasAttribute("target")).toBe(false);
  });

  it("追加の通信をしない（外部・同一オリジンの画像・CSS・フォント・favicon を読み込まない）", () => {
    expect(doc.querySelectorAll("img, iframe, object, embed, video, audio, source, picture").length).toBe(0);
    for (const link of doc.querySelectorAll("link")) {
      const rel = link.getAttribute("rel");
      if (rel === "canonical") continue; // 読み込みは発生しない
      expect(rel).toBe("icon");
      expect(link.getAttribute("href")).toBe("data:,"); // favicon.ico の自動取得を止める
    }
    expect(doc.querySelectorAll("[src], [href]:not(a):not(link), image, use").length).toBe(0);
    expect(indexHtml).not.toMatch(/url\(|@import/i);
    expect(doc.querySelectorAll("meta[http-equiv=refresh]").length).toBe(0); // 自動転送しない
  });

  it("主ボタンの高さは 56px 以上（CSS）", () => {
    const rule = indexHtml.match(/\.connect\s*\{([^}]*)\}/)?.[1] ?? "";
    const minHeight = Number(rule.match(/min-height:\s*(\d+)px/)?.[1]);
    expect(minHeight).toBeGreaterThanOrEqual(56);
  });

  it("連絡先らしき情報を載せていない", () => {
    const text = doc.body.textContent;
    expect(text).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.]+/); // メールアドレス
    expect(text).not.toMatch(/0\d{1,4}-?\d{1,4}-?\d{3,4}/); // 電話番号
  });
});

describe.each([
  ["public/index.html", indexHtml],
  ["public/qr.html", qrHtml],
  ["public/404.html", read("public/404.html")],
])("%s のメタ要素", (_name, html) => {
  const doc = parse(html);

  it("noindex,nofollow,noarchive と no-referrer がある", () => {
    expect(doc.querySelector('meta[name="robots"]')?.getAttribute("content")).toBe("noindex,nofollow,noarchive");
    expect(doc.querySelector('meta[name="referrer"]')?.getAttribute("content")).toBe("no-referrer");
  });
});

describe("名刺画像作成ページ（public/qr.html）", () => {
  const doc = parse(qrHtml);

  it("スクリプトは同一オリジンの外部ファイルだけ", () => {
    for (const script of doc.querySelectorAll("script")) {
      expect(script.getAttribute("src")).toMatch(/^\/[^/]/);
    }
  });

  it("名刺の内容を直接書いていない（名刺ページから読み取る）", () => {
    const card = readCard(parse(indexHtml));
    expect(qrHtml).not.toContain(card.name.trim());
    expect(qrHtml).not.toContain(card.handle.trim());
    expect(qrHtml).not.toContain(card.productionUrl);
  });

  it("qrcode-generator の版と MIT の許諾表示がある", () => {
    expect(qrHtml).toMatch(/qrcode-generator 2\.0\.4/);
    const license = read("public/vendor/qrcode-generator/LICENSE.txt");
    expect(license).toMatch(/Copyright \(c\) 2009 Kazuhiko Arase/);
    expect(license).toMatch(/Permission is hereby granted/);
    expect(read("public/vendor/qrcode-generator/qrcode.mjs")).toMatch(/Licensed under the MIT license/);
  });

  it("同梱の qrcode-generator は package.json の版と同じ", () => {
    const pkg = JSON.parse(read("node_modules/qrcode-generator/package.json"));
    expect(pkg.version).toBe("2.0.4");
    expect(read("public/vendor/qrcode-generator/qrcode.mjs")).toBe(
      read("node_modules/qrcode-generator/dist/qrcode.mjs"),
    );
  });
});

describe("セキュリティヘッダー（public/_headers）", () => {
  const headers = read("public/_headers");

  it("Referrer-Policy は no-referrer", () => {
    expect(headers).toMatch(/Referrer-Policy:\s*no-referrer\s*$/m);
  });

  it("CSP は外部のスクリプトや通信先を許可していない", () => {
    const csp = headers.match(/Content-Security-Policy:\s*(.+)/)[1];
    expect(csp).toMatch(/script-src 'self';/);
    expect(csp).toMatch(/connect-src 'self';/);
    expect(csp).not.toMatch(/https?:/);
  });
});
