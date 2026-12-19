// /qr.html のつなぎ込み。名刺の内容と本番 URL は、同じオリジンの名刺ページ（/）から読み取ります。
import qrcode from "./vendor/qrcode-generator/qrcode.mjs";
import { isProductionPage, readCard, validateCard } from "./lib/card.js";
import {
  IMAGE,
  QR,
  QUIET,
  TEXT_MAX_WIDTH,
  buildQrMatrix,
  fitFontSize,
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

function drawText(ctx, text, { y, maxSize, minSize, weight = 400, color = "#1f2933" }) {
  const measure = (t, size) => {
    ctx.font = `${weight} ${size}px ${FONT_FAMILY}`;
    return ctx.measureText(t).width;
  };
  const size = fitFontSize(measure, text, TEXT_MAX_WIDTH, maxSize, minSize);
  ctx.font = `${weight} ${size}px ${FONT_FAMILY}`;
  ctx.fillStyle = color;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  // minSize でも収まらないときは、maxWidth の指定で横に縮めて描く
  ctx.fillText(text, IMAGE.width / 2, y, TEXT_MAX_WIDTH);
}

function drawCard(card, { stamp }) {
  const canvas = document.createElement("canvas");
  canvas.width = IMAGE.width;
  canvas.height = IMAGE.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("この端末では画像を作成できません");

  // 紙の名刺のような地と枠
  ctx.fillStyle = "#fffdf8";
  ctx.fillRect(0, 0, IMAGE.width, IMAGE.height);
  ctx.strokeStyle = "#d8d2c4";
  ctx.lineWidth = 4;
  ctx.strokeRect(24, 24, IMAGE.width - 48, IMAGE.height - 48);

  if (stamp) drawText(ctx, stamp, { y: 96, maxSize: 40, minSize: 24, weight: 700, color: "#b42318" });
  drawText(ctx, card.name, { y: 220, maxSize: 104, minSize: 48, weight: 700 });
  drawText(ctx, card.handle, { y: 300, maxSize: 52, minSize: 32, color: "#52606d" });
  drawText(ctx, card.message, { y: 410, maxSize: 60, minSize: 32 });

  // QR の白地（ロゴや文字は重ねない）と QR 本体
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(QUIET.left, QUIET.top, QUIET.size, QUIET.size);
  const qr = renderQrPixels(buildQrMatrix(qrcode, card.productionUrl));
  const imageData = ctx.createImageData(qr.width, qr.height);
  imageData.data.set(qr.data);
  ctx.putImageData(imageData, QR.left, QR.top);

  drawText(ctx, "カメラで読み取ると名刺が開きます", { y: 1380, maxSize: 44, minSize: 28, weight: 700 });
  drawText(ctx, card.productionUrl, { y: 1450, maxSize: 34, minSize: 20, color: "#52606d" });
  if (stamp) drawText(ctx, stamp, { y: 1540, maxSize: 36, minSize: 24, weight: 700, color: "#b42318" });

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
  const marks = [card.sample ? "見本（仮の内容）" : null, isPreview ? "プレビュー・配布用ではありません" : null];
  const stamp = marks.filter(Boolean).join("／");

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
