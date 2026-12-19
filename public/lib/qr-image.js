// 名刺画像（PNG）とトップページの QR の作り方。canvas には依存しない純粋な関数だけを置き、tests/ でテストします。

export const IMAGE = Object.freeze({ width: 1080, height: 1620 });

/** 画像の中に置く縦型の名刺（55:91）。周りは背景色で、トップページと同じ見た目にする */
export const CARD = Object.freeze({ left: 68, top: 30, width: 944, height: 1560, padding: 72 });

export const QR = Object.freeze({
  version: 5,
  errorCorrection: "M",
  modules: 37,
  quietModules: 4,
  cell: 16,
  size: 592, // 37 × 16
  left: 244, // 左右中央
  top: 862,
});

/** QR の周りの無地の白（各辺 4セル = 64px）。名刺の白地の中に収め、文字や装飾を重ねない */
export const QUIET = Object.freeze({ left: 180, top: 798, size: 720 });
export const MIN_QUIET_PX = 64;

/** 名刺の中で文字を置ける範囲 */
export const TEXT = Object.freeze({
  left: CARD.left + CARD.padding,
  width: CARD.width - CARD.padding * 2,
  bottom: QUIET.top, // QR の余白より上だけに書く
});

/**
 * qrcode-generator で、バージョン5・誤り訂正M・バイトモードの QR を作る。
 * 戻り値は { size, isDark(row, col) }。
 */
export function buildQrMatrix(qrcode, text) {
  if (!/^[\x21-\x7e]+$/.test(text)) throw new Error("QR に入れる文字列は ASCII に限ります");
  const qr = qrcode(QR.version, QR.errorCorrection);
  qr.addData(text, "Byte");
  qr.make();
  const size = qr.getModuleCount();
  if (size !== QR.modules) throw new Error(`QR のセル数が想定と違います（${size}）`);
  return { size, isDark: (row, col) => qr.isDark(row, col) };
}

/**
 * QR 本体（592px 四方）の RGBA ピクセル列を作る。白地に黒セル。
 * canvas の ImageData にそのまま入れられる。
 */
export function renderQrPixels(matrix, cell = QR.cell) {
  const side = matrix.size * cell;
  const pixels = new Uint8ClampedArray(side * side * 4).fill(255);
  for (let row = 0; row < matrix.size; row += 1) {
    for (let col = 0; col < matrix.size; col += 1) {
      if (!matrix.isDark(row, col)) continue;
      for (let y = row * cell; y < (row + 1) * cell; y += 1) {
        for (let x = col * cell; x < (col + 1) * cell; x += 1) {
          const i = (y * side + x) * 4;
          pixels[i] = 0;
          pixels[i + 1] = 0;
          pixels[i + 2] = 0;
        }
      }
    }
  }
  return { width: side, height: side, data: pixels };
}

/**
 * QR を SVG にする（トップページに埋め込む用）。1セル = 1単位で、四辺に 4セルの白い余白を含める。
 * 黒セルは横に続く分をまとめて "M<x> <y>h<n>v1H<x>z" の形で書く。
 */
export function renderQrSvg(matrix, { label }) {
  const q = QR.quietModules;
  const side = matrix.size + q * 2;
  const runs = [];
  for (let row = 0; row < matrix.size; row += 1) {
    let col = 0;
    while (col < matrix.size) {
      if (!matrix.isDark(row, col)) {
        col += 1;
        continue;
      }
      const start = col;
      while (col < matrix.size && matrix.isDark(row, col)) col += 1;
      runs.push(`M${start + q} ${row + q}h${col - start}v1H${start + q}z`);
    }
  }
  const escaped = String(label).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  return (
    `<svg class="qr-code" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${side} ${side}" ` +
    `role="img" aria-label="${escaped}" shape-rendering="crispEdges">` +
    `<rect width="${side}" height="${side}" fill="#fff"/>` +
    `<path fill="#000" d="${runs.join("")}"/></svg>`
  );
}

/**
 * 横幅 maxWidth に収まる最大のフォントサイズを返す（maxSize から minSize まで 2px ずつ下げる）。
 * measure(text, size) は、そのサイズで描いたときの幅を返す関数。
 * minSize でも収まらないときは minSize を返し、描くときに横方向へ縮める。
 */
export function fitFontSize(measure, text, maxWidth, maxSize, minSize) {
  for (let size = maxSize; size > minSize; size -= 2) {
    if (measure(text, size) <= maxWidth) return size;
  }
  return minSize;
}

// 行の頭に来ないようにする文字（句読点・閉じ括弧など）
const NO_LINE_START = new Set([..."、。，．,.!?！？)）」』】〕〉》ーぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮ…・：；:;"]);

/**
 * 文字ごとに折り返して、各行が maxWidth に収まる行の配列にする（日本語向け。空白の位置は問わない）。
 * 句読点などが行頭に来るときは、前の行へ追い込む。
 */
export function wrapText(measure, text, maxWidth) {
  const lines = [];
  let line = "";
  for (const ch of text) {
    if (line !== "" && measure(line + ch) > maxWidth) {
      if (NO_LINE_START.has(ch)) {
        line += ch;
        continue;
      }
      lines.push(line);
      line = ch === " " ? "" : ch;
    } else {
      line += ch;
    }
  }
  if (line !== "") lines.push(line);
  return lines;
}

/**
 * 折り返した文章が maxLines 行に収まる最大のフォントサイズと、その行を返す。
 * measure(text, size) は幅を返す関数。minSize でも収まらないときは minSize で全行を返す。
 */
export function fitWrappedText(measure, text, maxWidth, maxLines, maxSize, minSize) {
  for (let size = maxSize; size >= minSize; size -= 2) {
    const lines = wrapText((t) => measure(t, size), text, maxWidth);
    if (lines.length <= maxLines || size - 2 < minSize) return { size, lines };
  }
  return { size: minSize, lines: wrapText((t) => measure(t, minSize), text, maxWidth) };
}

/** 保存するファイル名 */
export function imageFileName(username) {
  return `card-${username}.png`;
}
