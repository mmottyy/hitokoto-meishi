// トップページ（public/index.html）に埋め込む QR の SVG を作り直すスクリプト。
// 本番 URL（<link rel="canonical"> の href）を読み、<!-- qr-svg:start --> と <!-- qr-svg:end --> の間を書き換えます。
// 使い方：npm run qr:svg（本番 URL を変えたら実行する。tests/ が埋め込み済みの SVG と一致するか確かめます）
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import qrcode from "../public/vendor/qrcode-generator/qrcode.mjs";
import { validateProductionUrl } from "../public/lib/card.js";
import { buildQrMatrix, renderQrSvg } from "../public/lib/qr-image.js";

export const START = "<!-- qr-svg:start -->";
export const END = "<!-- qr-svg:end -->";

/** 本番 URL の QR を SVG にする */
export function buildQrSvg(url) {
  const checked = validateProductionUrl(url);
  if (!checked.ok) throw new Error(checked.error);
  return renderQrSvg(buildQrMatrix(qrcode, checked.value), { label: `名刺ページのQRコード（${checked.value}）` });
}

/** index.html の本番 URL を読み、埋め込みの SVG を差し替えた HTML を返す */
export function updateIndexHtml(html) {
  const url = html.match(/<link rel="canonical" href="([^"]*)">/)?.[1];
  if (!url) throw new Error('index.html に <link rel="canonical" href="..."> がありません');
  const start = html.indexOf(START);
  const end = html.indexOf(END);
  if (start < 0 || end < start) throw new Error(`index.html に ${START} と ${END} がありません`);
  return html.slice(0, start + START.length) + buildQrSvg(url) + html.slice(end);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const file = join(dirname(fileURLToPath(import.meta.url)), "..", "public", "index.html");
  const before = readFileSync(file, "utf8");
  const after = updateIndexHtml(before);
  writeFileSync(file, after);
  console.log(before === after ? "QR の SVG は最新でした。" : "QR の SVG を更新しました。");
}
