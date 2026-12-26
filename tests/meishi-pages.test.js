// 名刺ページ（public/index.html）と公開設定の点検
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseHTML } from "linkedom";
import { describe, expect, it } from "vitest";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => readFileSync(join(root, path), "utf8");
const indexHtml = read("public/index.html");
const appJs = read("public/app.js");
const doc = parseHTML(indexHtml).document;

describe("名刺ページ（public/index.html）", () => {
  it("リポジトリに個人の名刺情報や事前に作った QR を含まない", () => {
    // リポジトリの URL（github.com/mmottyy/...）以外に、仮の名刺の値が残っていない
    const withoutRepoUrl = indexHtml.replaceAll("https://github.com/mmottyy/hitokoto-meishi", "");
    expect(withoutRepoUrl).not.toMatch(/見本|motty|船酔い|data-meishi-sample|rel="canonical"/);
    expect(indexHtml).not.toMatch(/<svg/i);
    expect(existsSync(join(root, "public/qr.html"))).toBe(false);
    expect(existsSync(join(root, "scripts/build-qr-svg.mjs"))).toBe(false);
  });

  it("受け取った名刺・読み込めない名刺・見せる画面・初回設定の4つの画面がある", () => {
    for (const id of ["view-received", "view-invalid", "view-owner", "view-setup"]) {
      expect(doc.getElementById(id)?.hasAttribute("hidden"), id).toBe(true);
    }
  });

  it("受け取った名刺に「Xでつながる」「連絡先に保存」「自分の名刺です」と注意書きがある", () => {
    expect(doc.getElementById("received-x").textContent.trim()).toBe("Xでつながる");
    expect(doc.getElementById("received-x").getAttribute("href")).toBe("https://x.com/");
    // 新しいタブで開き、元のタブに名刺を残す。開いた先に window.opener と参照元を渡さない
    expect(doc.getElementById("received-x").getAttribute("target")).toBe("_blank");
    expect(doc.getElementById("received-x").getAttribute("rel")).toBe("noopener noreferrer");
    expect(doc.getElementById("received-vcard").textContent.trim()).toBe("連絡先に保存");
    expect(doc.getElementById("received-claim").textContent).toContain("これは自分の名刺です");
    expect(doc.querySelector(".disclaimer").textContent).toContain("この名刺の内容は作成者が入力したものです");
  });

  it("ツールの案内（ひとこと名刺で作成・自分の名刺も作る・GitHub）がある", () => {
    const links = doc.getElementById("tool-links");
    expect(links.textContent.replace(/\s+/g, " ").trim()).toBe("ひとこと名刺で作成 ・ 自分の名刺も作る ・ GitHub");
    const create = doc.getElementById("tool-create");
    expect(create.getAttribute("href")).toBe("/"); // # なしのトップ。同じタブで開く
    expect(create.hasAttribute("target")).toBe(false);
    const github = [...links.querySelectorAll("a")].find((a) => a.textContent === "GitHub");
    expect(github.getAttribute("href")).toBe("https://github.com/mmottyy/hitokoto-meishi");
    expect(github.getAttribute("target")).toBe("_blank");
    expect(github.getAttribute("rel")).toBe("noopener noreferrer");
  });

  it("ツールの案内は受け取った名刺・見せる画面・初回設定でだけ出す", () => {
    expect(appJs).toMatch(/VIEWS_WITH_TOOL_LINKS = new Set\(\["view-received", "view-owner", "view-setup"\]\)/);
  });

  it("新しいタブで開くリンクには、すべて rel=\"noopener noreferrer\" を付ける", () => {
    for (const a of doc.querySelectorAll('a[target="_blank"]')) {
      expect(a.getAttribute("rel"), a.outerHTML).toBe("noopener noreferrer");
    }
  });

  it("読み込めない名刺のメッセージ", () => {
    expect(doc.getElementById("invalid-heading").textContent).toBe("この名刺は読み込めませんでした");
  });

  it("見せる画面に「編集」「QR 画像を保存」とホーム画面追加の案内がある", () => {
    expect(doc.getElementById("owner-edit").textContent).toBe("編集");
    expect(doc.getElementById("owner-save-image").textContent).toBe("QR 画像を保存");
    expect(doc.getElementById("owner-a2hs").textContent).toContain("ホーム画面に追加すると、保存した名刺が消えにくくなります");
  });

  it("初回設定に表示名・ひとこと・X のユーザー名の入力がある", () => {
    for (const id of ["input-name", "input-message", "input-username"]) {
      expect(doc.querySelector(`label[for="${id}"]`), id).not.toBeNull();
    }
  });

  it("スクリプトは同一オリジンの外部ファイルだけ", () => {
    for (const script of doc.querySelectorAll("script")) expect(script.getAttribute("src")).toMatch(/^\/[^/]/);
  });

  it("アプリは名刺データを含まないトップから単独で起動する", () => {
    const href = (rel) => doc.querySelector(`link[rel="${rel}"]`).getAttribute("href");
    expect(href("icon")).toBe("/meishi.svg");
    expect(href("apple-touch-icon")).toBe("/meishi-180.png");
    expect(href("manifest")).toBe("/manifest.webmanifest");
    const manifest = JSON.parse(read("public/manifest.webmanifest"));
    expect(manifest).toMatchObject({ name: "ひとこと名刺", start_url: "/", display: "standalone" });
    for (const size of [192, 512]) {
      const icon = manifest.icons.find((item) => item.sizes === `${size}x${size}` && item.purpose === "any");
      expect(icon.src).toBe(`/meishi-${size}.png`);
      const png = readFileSync(join(root, "public", icon.src));
      expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([size, size]);
    }
  });

  it("qrcode-generator の版と MIT の許諾表示がある", () => {
    expect(indexHtml).toMatch(/qrcode-generator 2\.0\.4/);
    expect(read("public/vendor/qrcode-generator/LICENSE.txt")).toMatch(/Permission is hereby granted/);
    expect(read("public/vendor/qrcode-generator/qrcode.mjs")).toBe(read("node_modules/qrcode-generator/dist/qrcode.mjs"));
  });
});

describe("app.js の安全対策", () => {
  it("innerHTML などで HTML を組み立てない", () => {
    expect(appJs).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|document\.write/);
  });

  it("外部への通信をしない（fetch / XHR / sendBeacon を使わない）", () => {
    expect(appJs).not.toMatch(/\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket/);
  });

  it("X へのリンクは xProfileUrl で作る", () => {
    expect(appJs).toMatch(/\.href = xProfileUrl\(/);
    expect(appJs).not.toMatch(/https?:\/\/(?!www\.w3\.org)/);
  });
});

describe.each([
  ["public/index.html", indexHtml],
  ["public/404.html", read("public/404.html")],
])("%s のメタ要素", (_name, html) => {
  const d = parseHTML(html).document;

  it("noindex,nofollow,noarchive と no-referrer がある", () => {
    expect(d.querySelector('meta[name="robots"]')?.getAttribute("content")).toBe("noindex,nofollow,noarchive");
    expect(d.querySelector('meta[name="referrer"]')?.getAttribute("content")).toBe("no-referrer");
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
