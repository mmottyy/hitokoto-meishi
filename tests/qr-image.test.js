// 名刺画像の QR と、トップページの QR（SVG）のテスト（public/lib/qr-image.js）。
// 生成した QR を名刺画像と同じ位置に描き、別の読み取り処理（jsQR）で復号して確かめます。
import jsQR from "jsqr";
import { describe, expect, it } from "vitest";
import qrcode from "../public/vendor/qrcode-generator/qrcode.mjs";
import {
  CARD,
  IMAGE,
  MIN_QUIET_PX,
  QR,
  QUIET,
  TEXT,
  buildQrMatrix,
  fitFontSize,
  fitWrappedText,
  imageFileName,
  renderQrPixels,
  renderQrSvg,
  wrapText,
} from "../public/lib/qr-image.js";
import { decodeSvgQr } from "./helpers/svg-qr.js";

const PROD = "https://hitokoto-meishi.rough-moon-2a09.workers.dev/";

/** qr.js と同じ配置で、1080×1620 の画像に背景・名刺の白地・QR を描く（文字は省く） */
function composeImage(url) {
  const { width, height } = IMAGE;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) data.set([233, 230, 223, 255], i);
  const fill = (left, top, w, h) => {
    for (let y = top; y < top + h; y += 1) {
      for (let x = left; x < left + w; x += 1) data.set([255, 255, 255, 255], (y * width + x) * 4);
    }
  };
  fill(CARD.left, CARD.top, CARD.width, CARD.height);
  fill(QUIET.left, QUIET.top, QUIET.size, QUIET.size);
  const qr = renderQrPixels(buildQrMatrix(qrcode, url));
  for (let y = 0; y < qr.height; y += 1) {
    const row = qr.data.subarray(y * qr.width * 4, (y + 1) * qr.width * 4);
    data.set(row, ((QR.top + y) * width + QR.left) * 4);
  }
  return { width, height, data };
}

describe("名刺画像の寸法", () => {
  it("1080×1620 の画像に、縦型の名刺（55:91）を背景の余白つきで置く", () => {
    expect(IMAGE).toEqual({ width: 1080, height: 1620 });
    expect(CARD.width / CARD.height).toBeCloseTo(55 / 91, 2);
    expect(CARD.left * 2 + CARD.width).toBe(IMAGE.width);
    expect(CARD.top * 2 + CARD.height).toBe(IMAGE.height);
  });

  it("37セル×16px = 592px の QR を左右中央に置く", () => {
    expect(QR.modules * QR.cell).toBe(QR.size);
    expect(QR.size).toBe(592);
    expect(QR.left * 2 + QR.size).toBe(IMAGE.width);
  });

  it("QR の外側に各辺 64px（4セル）以上の白があり、名刺の白地からはみ出さない", () => {
    expect(MIN_QUIET_PX).toBe(QR.quietModules * QR.cell);
    const margins = [
      QR.left - QUIET.left,
      QUIET.left + QUIET.size - (QR.left + QR.size),
      QR.top - QUIET.top,
      QUIET.top + QUIET.size - (QR.top + QR.size),
    ];
    for (const m of margins) expect(m).toBeGreaterThanOrEqual(MIN_QUIET_PX);
    expect(QUIET.left).toBeGreaterThanOrEqual(CARD.left);
    expect(QUIET.top).toBeGreaterThanOrEqual(CARD.top);
    expect(QUIET.left + QUIET.size).toBeLessThanOrEqual(CARD.left + CARD.width);
    expect(QUIET.top + QUIET.size).toBeLessThanOrEqual(CARD.top + CARD.height);
  });

  it("文字は QR の余白より上だけに書く", () => {
    expect(TEXT.bottom).toBeLessThanOrEqual(QUIET.top);
    expect(TEXT.left).toBeGreaterThanOrEqual(CARD.left);
    expect(TEXT.left + TEXT.width).toBeLessThanOrEqual(CARD.left + CARD.width);
  });
});

describe("buildQrMatrix", () => {
  it("本番 URL はバージョン5（37セル）・誤り訂正 M で作れる", () => {
    expect(buildQrMatrix(qrcode, PROD).size).toBe(37);
  });

  it("84バイトの URL まで入る", () => {
    const url = `https://${"a".repeat(84 - 13)}.com/`;
    expect(url).toHaveLength(84);
    expect(buildQrMatrix(qrcode, url).size).toBe(37);
  });

  it("85バイト以上は入らない（勝手に大きな QR にしない）", () => {
    const url = `https://${"a".repeat(85 - 13)}.com/`;
    expect(() => buildQrMatrix(qrcode, url)).toThrow();
  });

  it("ASCII 以外は入れない", () => {
    expect(() => buildQrMatrix(qrcode, "https://名刺.example/")).toThrow();
  });
});

describe("名刺画像の QR を別の読み取り処理で復号する", () => {
  it.each([PROD, "https://meishi.example.com/"])("%s と完全一致する", (url) => {
    const img = composeImage(url);
    const result = jsQR(img.data, img.width, img.height);
    expect(result).not.toBeNull();
    expect(result.data).toBe(url);
    expect(result.version).toBe(5);
  });

  it("黒セルは QR の 592px 四方の中だけにあり、余白は無地の白", () => {
    const img = composeImage(PROD);
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -1;
    let maxY = -1;
    for (let y = QUIET.top; y < QUIET.top + QUIET.size; y += 1) {
      for (let x = QUIET.left; x < QUIET.left + QUIET.size; x += 1) {
        const i = (y * img.width + x) * 4;
        const [r, g, b] = img.data.subarray(i, i + 3);
        if (r < 128) {
          minX = Math.min(minX, x);
          minY = Math.min(minY, y);
          maxX = Math.max(maxX, x);
          maxY = Math.max(maxY, y);
        } else {
          expect(r === 255 && g === 255 && b === 255).toBe(true);
        }
      }
    }
    // 位置検出パターンが四隅にあるので、黒セルの範囲は QR 全体と一致する
    expect([minX, minY]).toEqual([QR.left, QR.top]);
    expect([maxX + 1, maxY + 1]).toEqual([QR.left + QR.size, QR.top + QR.size]);
  });
});

describe("renderQrSvg（トップページの QR）", () => {
  const matrix = buildQrMatrix(qrcode, PROD);
  const svg = renderQrSvg(matrix, { label: "QR" });

  it("37セルに四辺 4セルの白い余白を足した 45 単位四方で、白地にロゴなし", () => {
    expect(svg).toMatch(/viewBox="0 0 45 45"/);
    expect(svg).toMatch(/<rect width="45" height="45" fill="#fff"\/>/);
    expect(svg).not.toMatch(/<image|<text|<use/);
  });

  it("SVG のセルは画像の QR と同じ", () => {
    const { modules } = decodeSvgQr(svg);
    for (let row = 0; row < 37; row += 1) {
      for (let col = 0; col < 37; col += 1) {
        expect(modules[row + 4][col + 4]).toBe(matrix.isDark(row, col));
      }
    }
    // 余白の4セルに黒はない
    for (let i = 0; i < 45; i += 1) {
      for (const j of [0, 1, 2, 3, 41, 42, 43, 44]) {
        expect(modules[i][j]).toBe(false);
        expect(modules[j][i]).toBe(false);
      }
    }
  });

  it("SVG の QR を読み取ると URL と完全一致する", () => {
    expect(decodeSvgQr(svg).text).toBe(PROD);
  });

  it("ラベルの特殊文字はエスケープする", () => {
    expect(renderQrSvg(matrix, { label: '<a "b" & c>' })).toMatch(/aria-label="&lt;a &quot;b&quot; &amp; c>"/);
  });
});

describe("fitFontSize", () => {
  const measure = (text, size) => [...text].length * size; // 1文字 = size px の等幅とみなす

  it("収まる最大のサイズを選ぶ", () => {
    expect(fitFontSize(measure, "あ".repeat(10), 960, 104, 48)).toBe(96);
    expect(fitFontSize(measure, "あ", 960, 104, 48)).toBe(104);
  });

  it("最小でも収まらないときは最小サイズ（描くときに横へ縮める）", () => {
    expect(fitFontSize(measure, "あ".repeat(40), 960, 104, 48)).toBe(48);
  });
});

describe("wrapText / fitWrappedText", () => {
  const measure = (text) => [...text].length * 10; // 1文字 10px

  it("幅に収まるように文字ごとに折り返し、文字を落とさない", () => {
    const text = "NoteでAI個人開発日記書いています。AI系の勉強会によく参加していますので、お気軽にお声がけください。";
    const lines = wrapText(measure, text, 200);
    expect(lines.join("")).toBe(text);
    for (const line of lines) expect(measure(line)).toBeLessThanOrEqual(210); // 句読点の追い込み分だけ超えてよい
  });

  it("句読点は行頭に置かず、前の行へ追い込む", () => {
    expect(wrapText(measure, "あいう。えお", 30)).toEqual(["あいう。", "えお"]);
    expect(wrapText(measure, "あいう、えお", 30)).toEqual(["あいう、", "えお"]);
  });

  it("80文字のひとことも、行数に収まるサイズを選ぶ", () => {
    const m = (text, size) => [...text].length * size;
    const result = fitWrappedText(m, "あ".repeat(80), 800, 6, 52, 30);
    expect(result.lines.length).toBeLessThanOrEqual(6);
    expect(result.lines.join("")).toBe("あ".repeat(80));
  });

  it("最小サイズでも収まらないときは、最小サイズで全文を返す", () => {
    const m = (text, size) => [...text].length * size;
    const result = fitWrappedText(m, "あ".repeat(200), 300, 2, 40, 30);
    expect(result.size).toBe(30);
    expect(result.lines.join("")).toBe("あ".repeat(200));
  });
});

describe("imageFileName", () => {
  it("card-<ユーザー名>.png", () => {
    expect(imageFileName("motty")).toBe("card-motty.png");
  });
});
