#!/usr/bin/env node
// テンプレートから作ったリポジトリを、そのアプリ用に初期化します。
//
//   npm run init-app -- <アプリ名> ["表示名"]
//   例: npm run init-app -- leisure-menu "余暇メニュー"
//
// 通常は GitHub Actions（.github/workflows/init-from-template.yml）が最初の push で
// リポジトリ名を使って自動で実行するので、手で動かす必要はありません。
//
// 変更するもの:
//   - wrangler.jsonc の name（Worker 名 = 公開 URL）
//   - package.json の name と description
//   - public/ の HTML に入っている表示名
//   - README.md（アプリ用の短い README に差し替え）
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { applyEdits, modify, parse } from "jsonc-parser";

export const TEMPLATE_NAME = "workers-app-factory";
export const TEMPLATE_TITLE = "Workers App Factory";

/** Worker 名として使える形（英小文字・数字・ハイフン、63文字まで）に整える */
export function toWorkerName(input) {
  const name = String(input ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+/, "")
    .slice(0, 63)
    .replace(/-+$/, "");
  if (!name) throw new Error(`アプリ名「${input}」から Worker 名を作れません。英数字を含む名前にしてください。`);
  return name;
}

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

function htmlFiles(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return htmlFiles(path);
    return extname(path) === ".html" ? [path] : [];
  });
}

/**
 * 初期化を実行し、行った変更の一覧を返す。
 * すでに初期化済み（package.json の name がテンプレート名でない）なら何もしない。
 */
export function initApp({ root, name, title, force = false }) {
  const pkgPath = join(root, "package.json");
  const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
  if (pkg.name !== TEMPLATE_NAME && !force) {
    return { skipped: true, changes: [] };
  }

  const changes = [];
  const wranglerPath = join(root, "wrangler.jsonc");
  const wranglerText = readFileSync(wranglerPath, "utf8");
  const currentWorkerName = parse(wranglerText).name;

  // Deploy to Cloudflare ボタン経由だと、Cloudflare が Worker 名を設定済みのことがある。そのときは尊重する。
  const workerName =
    currentWorkerName && currentWorkerName !== TEMPLATE_NAME ? currentWorkerName : toWorkerName(name);
  const displayTitle = String(title || name || workerName).trim();

  if (currentWorkerName !== workerName) {
    const edits = modify(wranglerText, ["name"], workerName, {
      formattingOptions: { insertSpaces: true, tabSize: 2 },
    });
    writeFileSync(wranglerPath, applyEdits(wranglerText, edits));
    changes.push(`wrangler.jsonc: name = ${workerName}`);
  }

  pkg.name = workerName;
  pkg.description = `${displayTitle}（workers-app-factory から作成）`;
  writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`);
  changes.push(`package.json: name = ${workerName}`);

  const lockPath = join(root, "package-lock.json");
  if (existsSync(lockPath)) {
    const lock = JSON.parse(readFileSync(lockPath, "utf8"));
    lock.name = workerName;
    if (lock.packages?.[""]) lock.packages[""].name = workerName;
    writeFileSync(lockPath, `${JSON.stringify(lock, null, 2)}\n`);
    changes.push(`package-lock.json: name = ${workerName}`);
  }

  const publicDir = resolve(root, parse(readFileSync(wranglerPath, "utf8")).assets?.directory ?? "public");
  for (const file of htmlFiles(publicDir)) {
    const html = readFileSync(file, "utf8");
    if (!html.includes(TEMPLATE_TITLE)) continue;
    writeFileSync(file, html.replaceAll(TEMPLATE_TITLE, escapeHtml(displayTitle)));
    changes.push(`${file.slice(root.length + 1)}: 表示名 = ${displayTitle}`);
  }

  const readmeTemplate = join(root, "scripts", "templates", "APP_README.md");
  if (existsSync(readmeTemplate)) {
    const readme = readFileSync(readmeTemplate, "utf8")
      .replaceAll("{{title}}", displayTitle)
      .replaceAll("{{name}}", workerName);
    writeFileSync(join(root, "README.md"), readme);
    changes.push("README.md: アプリ用に差し替え");
  }

  return { skipped: false, workerName, title: displayTitle, changes };
}

function main(argv) {
  const args = argv.filter((a) => a !== "--force");
  const force = argv.includes("--force");
  const [name, title] = args;
  if (!name) {
    console.error('使い方: npm run init-app -- <アプリ名> ["表示名"]');
    process.exit(1);
  }
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const result = initApp({ root, name, title, force });
  if (result.skipped) {
    console.log("初期化済みのため、何もしませんでした（やり直す場合は --force）。");
    return;
  }
  console.log(`「${result.title}」（Worker 名: ${result.workerName}）として初期化しました。`);
  for (const change of result.changes) console.log(`  - ${change}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2));
}
