// 公開ファイル（public/）と Cloudflare 設定の点検。
// 「手元では動くのに本番だけ壊れる」「秘密情報を公開してしまう」を、PR の段階で止めるためのテストです。
// アプリを作り替えても、このファイルは基本的にそのまま使えます。
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, extname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parse as parseJsonc } from "jsonc-parser";
import { describe, expect, it } from "vitest";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const config = parseJsonc(readFileSync(join(root, "wrangler.jsonc"), "utf8"));
const publicDir = resolve(root, config.assets?.directory ?? "public");

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

const files = existsSync(publicDir) ? walk(publicDir) : [];
const htmlFiles = files.filter((f) => extname(f) === ".html");
const jsFiles = files.filter((f) => [".js", ".mjs"].includes(extname(f)));
const textFiles = files.filter((f) =>
  [".html", ".js", ".mjs", ".css", ".json", ".svg", ".txt", ".webmanifest", ""].includes(extname(f)),
);
const rel = (f) => relative(root, f);
const read = (f) => readFileSync(f, "utf8");

/** public/ 内の参照先（/a/b.css や ./lib/x.js）を実ファイルのパスにする。外部 URL なら null */
function resolveLocal(ref, fromFile) {
  const target = ref.trim().split(/[?#]/)[0];
  if (!target || /^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith("//")) return null;
  let path = target.startsWith("/") ? join(publicDir, target) : resolve(dirname(fromFile), target);
  if (target.endsWith("/")) path = join(path, "index.html");
  return path;
}

describe("Cloudflare の設定（wrangler.jsonc）", () => {
  it("Worker の名前が使える形式になっている", () => {
    expect(config.name).toMatch(/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/);
  });

  it("PR プレビュー用の previews 設定がある（ないと PR のプレビュー作成が失敗する）", () => {
    expect(config.previews).toBeTypeOf("object");
  });

  it("公開フォルダに index.html がある", () => {
    expect(existsSync(join(publicDir, "index.html"))).toBe(true);
  });

  it("Worker のコード（main）がないのに assets.binding を書いていない", () => {
    if (!config.main) expect(config.assets?.binding).toBeUndefined();
  });

  it("main を書いたなら、そのファイルが存在する", () => {
    if (config.main) expect(existsSync(resolve(root, config.main))).toBe(true);
  });

  it("404-page にしているなら 404.html がある", () => {
    if (config.assets?.not_found_handling === "404-page") {
      expect(existsSync(join(publicDir, "404.html"))).toBe(true);
    }
  });

  it("セキュリティヘッダー（_headers）に CSP がある", () => {
    const headers = join(publicDir, "_headers");
    expect(existsSync(headers)).toBe(true);
    expect(read(headers)).toMatch(/Content-Security-Policy:/);
  });
});

describe.each(htmlFiles.map((f) => [rel(f), f]))("%s", (_name, file) => {
  const html = read(file);

  it("基本の要素（lang・title・viewport）がある", () => {
    expect(html).toMatch(/<html[^>]*\slang="[^"]+"/i);
    expect(html).toMatch(/<title>[^<\s][^<]*<\/title>/i);
    expect(html).toMatch(/<meta[^>]+name="viewport"/i);
  });

  it("インラインのスクリプトがない（CSP で本番だけ動かなくなるため）", () => {
    const inline = [...html.matchAll(/<script\b([^>]*)>/gi)]
      .map((m) => m[1])
      .filter((attrs) => !/\ssrc=/i.test(attrs) && !/type="application\/ld\+json"/i.test(attrs));
    expect(inline, "JavaScript は外部ファイルにして <script src> で読み込んでください").toEqual([]);
  });

  it("onclick などのイベント属性・javascript: URL がない", () => {
    const tags = html.match(/<[a-z][^>]*>/gi) ?? [];
    const bad = tags.filter((t) => /\son[a-z]+\s*=/i.test(t) || /=\s*["']?\s*javascript:/i.test(t));
    expect(bad, "addEventListener を使ってください").toEqual([]);
  });

  it("参照している public/ 内のファイルが存在する", () => {
    const refs = [...html.matchAll(/\s(?:src|href)\s*=\s*"([^"]*)"/gi)].map((m) => m[1]);
    const missing = refs.filter((ref) => {
      const path = resolveLocal(ref, file);
      return path !== null && !existsSync(path);
    });
    expect(missing).toEqual([]);
  });
});

describe("JavaScript の import", () => {
  it.each(jsFiles.map((f) => [rel(f), f]))("%s の import 先が存在する", (_name, file) => {
    const code = read(file);
    const specs = [
      ...code.matchAll(/(?:import|export)\s[^'"]*?from\s*["']([^"']+)["']/g),
      ...code.matchAll(/import\s*\(?\s*["']([^"']+)["']/g),
    ].map((m) => m[1]);
    const missing = specs.filter((spec) => {
      if (!/^\.{0,2}\//.test(spec)) return false;
      return !existsSync(resolveLocal(spec, file));
    });
    expect(missing).toEqual([]);
  });
});

describe("秘密情報", () => {
  const patterns = [
    ["秘密鍵", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
    ["AWS アクセスキー", /\bAKIA[0-9A-Z]{16}\b/],
    ["OpenAI / Anthropic などの API キー", /\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{20,}/],
    ["GitHub トークン", /\b(?:ghp|gho|ghu|ghs)_[A-Za-z0-9]{36}\b|\bgithub_pat_[A-Za-z0-9_]{20,}/],
    ["Slack トークン", /\bxox[abprs]-[A-Za-z0-9-]{10,}/],
    ["Cloudflare API トークンらしき代入", /CLOUDFLARE_API_TOKEN\s*[:=]\s*["'][^"']{20,}/],
  ];

  it.each(textFiles.map((f) => [rel(f), f]))("%s に秘密情報らしき文字列がない", (_name, file) => {
    const text = read(file);
    const found = patterns.filter(([, re]) => re.test(text)).map(([label]) => label);
    expect(found, "public/ のファイルは誰でも読めます。秘密情報は Worker 側に置いてください").toEqual([]);
  });
});
