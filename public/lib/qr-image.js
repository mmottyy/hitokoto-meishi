// QR の作り方と、保存用の QR 画像（PNG）の配置。canvas や DOM には依存しない純粋な関数だけを置き、tests/ でテストします。

export const ERROR_CORRECTION = "M";
/** QR の四辺に取る白い余白のセル数 */
export const QUIET_MODULES = 4;

/** 保存用の画像 */
export const IMAGE = Object.freeze({ width: 1080, height: 1620 });
/** 画像の中で QR（余白を含む白地）が使える最大の幅と、下端の位置 */
export const QR_AREA = Object.freeze({ maxSize: 880, bottom: 1500 });
/** 文字を置ける範囲（左右 80px の余白） */
export const TEXT = Object.freeze({ left: 80, width: 920 });

/**
 * qrcode-generator で、誤り訂正 M・バイトモードの QR を作る。バージョンはデータの長さに合わせて自動で選ぶ。
 * 戻り値は { size, isDark(row, col) }。
 */
export function buildQrMatrix(qrcode, text) {
  if (!/^[\x21-\x7e]+$/.test(text)) throw new Error("QR に入れる文字列は ASCII に限ります");
  const qr = qrcode(0, ERROR_CORRECTION);
  qr.addData(text, "Byte");
  qr.make();
  const size = qr.getModuleCount();
  return { size, isDark: (row, col) => qr.isDark(row, col) };
}

/**
 * 黒セルを SVG の path の d 属性にする。四辺に QUIET_MODULES セルの余白を足した座標で、
 * 横に続く黒セルを "M<x> <y>h<n>v1H<x>z" にまとめる。viewBox は 0 0 <side> <side>。
 */
export function qrPathData(matrix) {
  const q = QUIET_MODULES;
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
  return { side: matrix.size + q * 2, d: runs.join("") };
}

/**
 * 保存用画像の QR の配置。セルは整数 px にし、四辺に 4セルの白い余白を必ず取る。
 * 戻り値の quiet は白地（余白込み）、qr は黒セルを描く範囲。
 */
export function layoutQr(modules) {
  const cell = Math.floor(QR_AREA.maxSize / (modules + QUIET_MODULES * 2));
  if (cell < 4) throw new Error("QR が大きすぎます");
  const size = modules * cell;
  const quietSize = size + QUIET_MODULES * cell * 2;
  const quietLeft = Math.floor((IMAGE.width - quietSize) / 2);
  const quietTop = QR_AREA.bottom - quietSize;
  return {
    cell,
    quiet: { left: quietLeft, top: quietTop, size: quietSize },
    qr: { left: quietLeft + QUIET_MODULES * cell, top: quietTop + QUIET_MODULES * cell, size },
  };
}

/** QR 本体の RGBA ピクセル列（白地に黒セル）。canvas の ImageData にそのまま入れられる */
export function renderQrPixels(matrix, cell) {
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
 * 横幅 maxWidth に収まる最大のフォントサイズを返す（maxSize から minSize まで 2px ずつ下げる）。
 * measure(text, size) は幅を返す関数。minSize でも収まらないときは minSize を返す（描くときに横へ縮める）。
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
 * 文字ごとに折り返して、各行が maxWidth に収まる行の配列にする（日本語向け）。
 * 句読点などが行頭に来るときは、前の行へ追い込む。絵文字などのサロゲートペアは分けない。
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
  for (let size = maxSize; size > minSize; size -= 2) {
    const lines = wrapText((t) => measure(t, size), text, maxWidth);
    if (lines.length <= maxLines) return { size, lines };
  }
  return { size: minSize, lines: wrapText((t) => measure(t, minSize), text, maxWidth) };
}

/** 保存する QR 画像のファイル名 */
export function imageFileName(username) {
  return `card-${username}.png`;
}
