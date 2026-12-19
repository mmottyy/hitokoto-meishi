// 名刺画像の QR（public/lib/qr-image.js）のテスト。
// 生成した QR を名刺画像と同じ位置に描き、別の読み取り処理（jsQR）で復号して確かめます。
import jsQR from "jsqr";
import { describe, expect, it } from "vitest";
import qrcode from "../public/vendor/qrcode-generator/qrcode.mjs";
import {
  IMAGE,
  MIN_QUIET_PX,
  QR,
  QUIET,
  buildQrMatrix,
  fitFontSize,
  imageFileName,
  renderQrPixels,
} from "../public/lib/qr-image.js";

const PROD = "https://hitokoto-meishi.rough-moon-2a09.workers.dev/";

/** qr.js と同じ配置で、1080×1620 の画像に白地と QR を描く（文字は省く） */
function composeImage(url, { background = [255, 253, 248] } = {}) {
  const { width, height } = IMAGE;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) data.set([...background, 255], i);
  for (let y = QUIET.top; y < QUIET.top + QUIET.size; y += 1) {
    for (let x = QUIET.left; x < QUIET.left + QUIET.size; x += 1) data.set([255, 255, 255, 255], (y * width + x) * 4);
  }
  const qr = renderQrPixels(buildQrMatrix(qrcode, url));
  for (let y = 0; y < qr.height; y += 1) {
    const row = qr.data.subarray(y * qr.width * 4, (y + 1) * qr.width * 4);
    data.set(row, ((QR.top + y) * width + QR.left) * 4);
  }
  return { width, height, data };
}

function isDarkPixel(img, x, y) {
  const i = (y * img.width + x) * 4;
  return img.data[i] < 128;
}

describe("QR の寸法", () => {
  it("1080×1620 の画像に、37セル×16px = 592px の QR を置く", () => {
    expect(IMAGE).toEqual({ width: 1080, height: 1620 });
    expect(QR.modules * QR.cell).toBe(QR.size);
    expect(QR.size).toBe(592);
    expect([QR.left, QR.top]).toEqual([244, 582]);
  });

  it("白地 804px 四方は左右中央で、QR の外側に各辺 64px（4セル）以上の白がある", () => {
    expect(QUIET.left + QUIET.size + QUIET.left).toBe(IMAGE.width);
    const margins = [
      QR.left - QUIET.left,
      QUIET.left + QUIET.size - (QR.left + QR.size),
      QR.top - QUIET.top,
      QUIET.top + QUIET.size - (QR.top + QR.size),
    ];
    for (const m of margins) expect(m).toBeGreaterThanOrEqual(MIN_QUIET_PX);
    expect(MIN_QUIET_PX).toBe(4 * QR.cell);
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

  it("黒セルは QR の 592px 四方の中だけにあり、白地の残りは無地の白", () => {
    const img = composeImage(PROD);
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -1;
    let maxY = -1;
    for (let y = QUIET.top; y < QUIET.top + QUIET.size; y += 1) {
      for (let x = QUIET.left; x < QUIET.left + QUIET.size; x += 1) {
        const i = (y * img.width + x) * 4;
        const [r, g, b] = img.data.subarray(i, i + 3);
        if (isDarkPixel(img, x, y)) {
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

describe("imageFileName", () => {
  it("card-<ユーザー名>.png", () => {
    expect(imageFileName("motty")).toBe("card-motty.png");
  });
});
