// QR（public/lib/qr-image.js）のテスト。名刺ページの URL を QR にし、別の読み取り処理（jsQR）で復号して確かめます。
import jsQR from "jsqr";
import { describe, expect, it } from "vitest";
import qrcode from "../public/vendor/qrcode-generator/qrcode.mjs";
import { buildCardUrl } from "../public/lib/card.js";
import {
  IMAGE,
  QR_AREA,
  QUIET_MODULES,
  buildQrMatrix,
  fitFontSize,
  fitWrappedText,
  imageFileName,
  layoutQr,
  qrPathData,
  renderQrPixels,
  wrapText,
} from "../public/lib/qr-image.js";

const ORIGIN = "https://hitokoto-meishi.rough-moon-2a09.workers.dev";
const cards = {
  日本語: { name: "船酔い", message: "NoteでAI個人開発日記書いています。お気軽にお声がけください。", username: "example_01" },
  最長の絵文字: { name: "😀".repeat(14), message: "🍣".repeat(60), username: "a".repeat(15) },
  ひとことなし: { name: "A", message: "", username: "a" },
};

/** 保存用画像と同じ配置で、白い画像に QR を描く（文字は省く） */
function composeImage(url) {
  const matrix = buildQrMatrix(qrcode, url);
  const layout = layoutQr(matrix.size);
  const { width, height } = IMAGE;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  const qr = renderQrPixels(matrix, layout.cell);
  for (let y = 0; y < qr.height; y += 1) {
    data.set(qr.data.subarray(y * qr.width * 4, (y + 1) * qr.width * 4), ((layout.qr.top + y) * width + layout.qr.left) * 4);
  }
  return { width, height, data, layout, matrix };
}

/** 画面の QR（SVG の path）をピクセルにして読み取る */
function decodePath({ side, d }, cell = 6) {
  const modules = Array.from({ length: side }, () => Array(side).fill(false));
  const runs = [...d.matchAll(/M(\d+) (\d+)h(\d+)v1H\d+z/g)];
  expect(runs.map((m) => m[0]).join("")).toBe(d);
  for (const [, x, y, n] of runs) for (let i = 0; i < Number(n); i += 1) modules[Number(y)][Number(x) + i] = true;
  const px = side * cell;
  const data = new Uint8ClampedArray(px * px * 4).fill(255);
  for (let y = 0; y < px; y += 1) {
    for (let x = 0; x < px; x += 1) {
      if (modules[Math.floor(y / cell)][Math.floor(x / cell)]) data.set([0, 0, 0, 255], (y * px + x) * 4);
    }
  }
  return { modules, result: jsQR(data, px, px) };
}

describe("buildQrMatrix", () => {
  it("誤り訂正 M で、URL の長さに合わせてバージョンを選ぶ", () => {
    const short = buildQrMatrix(qrcode, `${ORIGIN}/`);
    const long = buildQrMatrix(qrcode, buildCardUrl(ORIGIN, cards.最長の絵文字));
    expect(short.size).toBeLessThan(long.size);
    expect((long.size - 17) % 4).toBe(0);
  });

  it("ASCII 以外は入れない", () => {
    expect(() => buildQrMatrix(qrcode, "https://名刺.example/")).toThrow();
  });
});

describe.each(Object.entries(cards))("%s の名刺", (_label, card) => {
  const url = buildCardUrl(ORIGIN, card);

  it("保存用画像の QR を読み取ると、名刺ページの URL と完全一致する", () => {
    const img = composeImage(url);
    const result = jsQR(img.data, img.width, img.height);
    expect(result?.data).toBe(url);
  });

  it("画面の QR（SVG）を読み取ると、名刺ページの URL と完全一致する", () => {
    const path = qrPathData(buildQrMatrix(qrcode, url));
    expect(decodePath(path).result?.data).toBe(url);
  });

  it("QR の外側に 4セル以上の白い余白がある", () => {
    const { layout, data, width } = composeImage(url);
    expect(layout.qr.left - layout.quiet.left).toBe(QUIET_MODULES * layout.cell);
    expect(layout.qr.top - layout.quiet.top).toBe(QUIET_MODULES * layout.cell);
    expect(layout.cell).toBeGreaterThanOrEqual(4);
    // 白地の中で QR 本体の外側に黒はない
    for (let y = layout.quiet.top; y < layout.quiet.top + layout.quiet.size; y += 1) {
      for (let x = layout.quiet.left; x < layout.quiet.left + layout.quiet.size; x += 1) {
        const inside = x >= layout.qr.left && x < layout.qr.left + layout.qr.size && y >= layout.qr.top && y < layout.qr.top + layout.qr.size;
        if (!inside) expect(data[(y * width + x) * 4]).toBe(255);
      }
    }
  });
});

describe("layoutQr", () => {
  it.each([21, 37, 77, 89, 97])("%i セルでも画像の中に収まり、左右中央", (modules) => {
    const l = layoutQr(modules);
    expect(l.quiet.size).toBeLessThanOrEqual(QR_AREA.maxSize);
    expect(l.quiet.left).toBeGreaterThanOrEqual(0);
    expect(Math.abs(l.quiet.left * 2 + l.quiet.size - IMAGE.width)).toBeLessThanOrEqual(1);
    expect(l.quiet.top + l.quiet.size).toBe(QR_AREA.bottom);
    expect(l.qr.size).toBe(modules * l.cell);
  });
});

describe("qrPathData", () => {
  it("四辺に 4セルの余白を足した座標で、余白に黒はない", () => {
    const matrix = buildQrMatrix(qrcode, `${ORIGIN}/`);
    const path = qrPathData(matrix);
    expect(path.side).toBe(matrix.size + 8);
    const { modules } = decodePath(path);
    for (let i = 0; i < path.side; i += 1) {
      for (const j of [0, 1, 2, 3, path.side - 4, path.side - 3, path.side - 2, path.side - 1]) {
        expect(modules[i][j]).toBe(false);
        expect(modules[j][i]).toBe(false);
      }
    }
  });
});

describe("文字の配置", () => {
  const measure = (text, size) => [...text].length * size;

  it("fitFontSize は収まる最大のサイズを選ぶ", () => {
    expect(fitFontSize(measure, "あ".repeat(10), 960, 104, 48)).toBe(96);
    expect(fitFontSize(measure, "あ".repeat(40), 960, 104, 48)).toBe(48);
  });

  it("wrapText は文字を落とさず、句読点を行頭に置かない", () => {
    const m = (t) => [...t].length * 10;
    expect(wrapText(m, "あいう。えお", 30)).toEqual(["あいう。", "えお"]);
    expect(wrapText(m, "🍣".repeat(5), 20)).toEqual(["🍣🍣", "🍣🍣", "🍣"]);
  });

  it("fitWrappedText は60文字のひとことを行数に収める", () => {
    const result = fitWrappedText(measure, "あ".repeat(60), 920, 3, 48, 28);
    expect(result.lines.length).toBeLessThanOrEqual(3);
    expect(result.lines.join("")).toBe("あ".repeat(60));
  });

  it("imageFileName", () => {
    expect(imageFileName("example")).toBe("card-example.png");
  });
});
