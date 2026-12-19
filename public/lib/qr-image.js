// 名刺画像（PNG）の寸法と QR の描き方。canvas には依存しない純粋な関数だけを置き、tests/ でテストします。

export const IMAGE = Object.freeze({ width: 1080, height: 1620 });

export const QR = Object.freeze({
  version: 5,
  errorCorrection: "M",
  modules: 37,
  cell: 16,
  size: 592, // 37 × 16
  left: 244,
  top: 582,
});

/** QR の周りの白地（黒セルの外側に各辺 106px の白。最低 64px = 4セル分を満たす） */
export const QUIET = Object.freeze({ left: 138, top: 476, size: 804 });
export const MIN_QUIET_PX = 64;

/** 文字を置ける横幅（左右に 60px の余白） */
export const TEXT_MAX_WIDTH = 960;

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

/** 保存するファイル名 */
export function imageFileName(username) {
  return `card-${username}.png`;
}
