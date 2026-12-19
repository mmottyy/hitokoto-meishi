// /qr.html のつなぎ込み。名刺の内容と本番 URL は、同じオリジンの名刺ページ（/）から読み取ります。
import qrcode from "./vendor/qrcode-generator/qrcode.mjs";
import { isProductionPage, readCard, validateCard } from "./lib/card.js";
import {
  CARD,
  IMAGE,
  QR,
  QUIET,
  TEXT,
  buildQrMatrix,
  fitFontSize,
  fitWrappedText,
  imageFileName,
  renderQrPixels,
} from "./lib/qr-image.js";

const FONT_FAMILY = 'system-ui, -apple-system, "Hiragino Sans", "Noto Sans JP", sans-serif';
const $ = (id) => document.getElementById(id);

function showError(message) {
  const banner = $("error-banner");
  banner.textContent = message;
  banner.hidden = false;
  $("loading").hidden = true;
  $("image-slot").replaceChildren();
  $("save").disabled = true;
  $("share").hidden = true;
}

async function loadCard() {
  const res = await fetch("/", { cache: "no-store", credentials: "omit" });
  if (!res.ok) throw new Error(`名刺ページを読み込めませんでした（${res.status}）`);
  const doc = new DOMParser().parseFromString(await res.text(), "text/html");
  return validateCard(readCard(doc));
}

const fontOf = (size, weight) => `${weight} ${size}px ${FONT_FAMILY}`;

/** 1行の文字を、幅に収まる大きさで描く（align: left は名刺の文字の左端、center は画像の中央） */
function drawLine(ctx, text, { y, maxSize, minSize, weight = 400, color = "#1f2933", align = "left" }) {
  const measure = (t, size) => {
    ctx.font = fontOf(size, weight);
    return ctx.measureText(t).width;
  };
  const size = fitFontSize(measure, text, TEXT.width, maxSize, minSize);
  ctx.font = fontOf(size, weight);
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = "alphabetic";
  const x = align === "center" ? IMAGE.width / 2 : TEXT.left;
  // minSize でも収まらないときは、maxWidth の指定で横に縮めて描く
  ctx.fillText(text, x, y, TEXT.width);
  return size;
}

/** 折り返しのある文章（ひとこと）を、QR の余白より上に収まるように描く */
function drawParagraph(ctx, text, { top, bottom }) {
  const measure = (t, size) => {
    ctx.font = fontOf(size, 400);
    return ctx.measureText(t).width;
  };
  const lineHeight = (size) => Math.round(size * 1.6);
  let fitted = fitWrappedText(measure, text, TEXT.width, 6, 52, 30);
  // 行数が多くて下にはみ出すときは、さらに小さくする
  while (top + lineHeight(fitted.size) * fitted.lines.length > bottom && fitted.size > 20) {
    const size = fitted.size - 2;
    fitted = fitWrappedText(measure, text, TEXT.width, 99, size, size);
  }
  ctx.font = fontOf(fitted.size, 400);
  ctx.fillStyle = "#1f2933";
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  fitted.lines.forEach((line, i) => {
    ctx.fillText(line, TEXT.left, top + fitted.size + lineHeight(fitted.size) * i, TEXT.width);
  });
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawCard(card, { stamp }) {
  const canvas = document.createElement("canvas");
  canvas.width = IMAGE.width;
  canvas.height = IMAGE.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("この端末では画像を作成できません");

  // トップページと同じ：背景の上に、白地・細い枠・薄い影の縦型名刺（55:91）
  ctx.fillStyle = "#e9e6df";
  ctx.fillRect(0, 0, IMAGE.width, IMAGE.height);
  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.10)";
  ctx.shadowBlur = 36;
  ctx.shadowOffsetY = 12;
  roundRect(ctx, CARD.left, CARD.top, CARD.width, CARD.height, 14);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.restore();
  roundRect(ctx, CARD.left + 1, CARD.top + 1, CARD.width - 2, CARD.height - 2, 13);
  ctx.strokeStyle = "#d8d2c4";
  ctx.lineWidth = 2;
  ctx.stroke();

  if (stamp) drawLine(ctx, stamp, { y: CARD.top + 52, maxSize: 30, minSize: 20, weight: 700, color: "#b42318", align: "center" });
  const top = CARD.top + CARD.padding + 24;
  const nameSize = drawLine(ctx, card.name, { y: top + 96, maxSize: 112, minSize: 48, weight: 700 });
  drawLine(ctx, card.handle, { y: top + nameSize + 76, maxSize: 48, minSize: 28, color: "#52606d" });
  drawParagraph(ctx, card.message, { top: top + nameSize + 130, bottom: TEXT.bottom - 24 });

  // QR の白い余白（名刺の白地の中。文字や装飾は重ねない）と QR 本体
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(QUIET.left, QUIET.top, QUIET.size, QUIET.size);
  const qr = renderQrPixels(buildQrMatrix(qrcode, card.productionUrl));
  const imageData = ctx.createImageData(qr.width, qr.height);
  imageData.data.set(qr.data);
  ctx.putImageData(imageData, QR.left, QR.top);

  if (stamp) drawLine(ctx, stamp, { y: CARD.top + CARD.height - 30, maxSize: 30, minSize: 20, weight: 700, color: "#b42318", align: "center" });
  return canvas;
}

function toPngBlob(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("画像を作成できませんでした"))), "image/png");
  });
}

function setupSave(blob, fileName, alt) {
  const url = URL.createObjectURL(blob);
  const img = document.createElement("img");
  img.className = "card-image";
  img.id = "card-image";
  img.width = IMAGE.width;
  img.height = IMAGE.height;
  img.alt = alt;
  img.src = url;
  $("image-slot").replaceChildren(img);
  $("loading").hidden = true;

  const save = $("save");
  save.disabled = false;
  save.addEventListener("click", () => {
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    document.body.append(a);
    a.click();
    a.remove();
  });

  const file = typeof File === "function" ? new File([blob], fileName, { type: "image/png" }) : null;
  if (file && navigator.canShare?.({ files: [file] })) {
    const share = $("share");
    share.hidden = false;
    share.addEventListener("click", async () => {
      try {
        await navigator.share({ files: [file] });
      } catch {
        // キャンセルされたときなど。保存できたかは端末側で確認してもらう
      }
    });
  }
}

async function main() {
  let result;
  try {
    result = await loadCard();
  } catch {
    showError("名刺のデータを読み込めませんでした。通信状態を確認して、ページを再読み込みしてください。");
    return;
  }
  if (!result.ok) {
    showError(`名刺のデータに問題があるため、画像を作成しませんでした：${result.errors.join(" / ")}`);
    return;
  }
  const { card } = result;

  const isPreview = !isProductionPage(location.href, card.productionUrl);
  if (isPreview) {
    const banner = $("preview-banner");
    banner.textContent = `プレビュー表示中：この画像はマージ前の内容を確認するためのものです。配布用の画像は本番（${card.productionUrl}qr.html）から保存してください。QR の行き先は本番 URL です。`;
    banner.hidden = false;
  }
  const stamp = isPreview ? "プレビュー・配布用ではありません" : "";

  try {
    const blob = await toPngBlob(drawCard(card, { stamp }));
    const alt = `${card.name}（${card.handle}）の名刺画像。ひとこと「${card.message}」。QRコードの読み取り先は ${card.productionUrl}`;
    setupSave(blob, imageFileName(card.username), alt);
    const target = $("qr-target");
    target.textContent = `QR の読み取り先：${card.productionUrl}`;
    target.hidden = false;
  } catch {
    showError("画像を作成できませんでした。ページを再読み込みしてください。");
  }
}

main();
