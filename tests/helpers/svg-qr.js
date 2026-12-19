// テスト用：トップページの QR の SVG を、ブラウザを使わずにピクセルへ描いて jsQR で読み取る。
// SVG の path（"M<x> <y>h<n>v1H<x>z" の並び）から黒セルを取り出すので、SVG の中身そのものを確かめられる。
import jsQR from "jsqr";

export function decodeSvgQr(svg, { cell = 8 } = {}) {
  const side = Number(svg.match(/viewBox="0 0 (\d+) \1"/)?.[1]);
  if (!side) throw new Error("viewBox が正方形ではありません");
  const d = svg.match(/<path fill="#000" d="([^"]*)"/)?.[1] ?? "";
  const modules = Array.from({ length: side }, () => Array(side).fill(false));
  const runs = [...d.matchAll(/M(\d+) (\d+)h(\d+)v1H(\d+)z/g)];
  if (runs.map((m) => m[0]).join("") !== d) throw new Error("path の形式が想定と違います");
  for (const [, x, y, n] of runs) {
    for (let i = 0; i < Number(n); i += 1) modules[Number(y)][Number(x) + i] = true;
  }
  const px = side * cell;
  const data = new Uint8ClampedArray(px * px * 4).fill(255);
  for (let y = 0; y < px; y += 1) {
    for (let x = 0; x < px; x += 1) {
      if (!modules[Math.floor(y / cell)][Math.floor(x / cell)]) continue;
      const i = (y * px + x) * 4;
      data[i] = 0;
      data[i + 1] = 0;
      data[i + 2] = 0;
    }
  }
  const result = jsQR(data, px, px);
  return { modules, text: result?.data ?? null, version: result?.version ?? null };
}
