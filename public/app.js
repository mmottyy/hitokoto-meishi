// ひとこと名刺の画面のつなぎ込み。
// URL の # に名刺があれば受け取った人の画面、なければ端末に保存した名刺の「見せる画面」、それもなければ初回設定。
import {
  buildCardUrl,
  buildVcard,
  createCardStore,
  formatHandle,
  isTemporaryHost,
  parseHash,
  sameCard,
  validateCard,
  vcardFileName,
  xProfileUrl,
} from "./lib/card.js";
import {
  IMAGE,
  TEXT,
  buildQrMatrix,
  fitFontSize,
  fitWrappedText,
  imageFileName,
  layoutQr,
  qrPathData,
  renderQrPixels,
} from "./lib/qr-image.js";

const FONT_FAMILY = 'system-ui, -apple-system, "Hiragino Sans", "Noto Sans JP", sans-serif';
const SVG_NS = "http://www.w3.org/2000/svg";
const $ = (id) => document.getElementById(id);

function getStorage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
const store = createCardStore(getStorage());

let qrcodePromise = null;
/** QR のライブラリは、持ち主の画面で必要になったときだけ読み込む */
function loadQrcode() {
  qrcodePromise ??= import("./vendor/qrcode-generator/qrcode.mjs").then((m) => m.default);
  return qrcodePromise;
}

/** ツールの案内（ひとこと名刺で作成・自分の名刺も作る・GitHub）を出す画面 */
const VIEWS_WITH_TOOL_LINKS = new Set(["view-received", "view-owner", "view-setup"]);

function showView(id) {
  for (const view of document.querySelectorAll(".view")) view.hidden = view.id !== id;
  $("tool-links").hidden = !VIEWS_WITH_TOOL_LINKS.has(id);
  window.scrollTo(0, 0);
}

function downloadBlob(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function cardUrlOf(card) {
  return buildCardUrl(location.origin, card);
}

// --- 受け取った人の画面 ---

function renderReceived(card) {
  $("received-name").textContent = card.name;
  $("received-handle").textContent = formatHandle(card.username);
  const message = $("received-message");
  message.textContent = card.message;
  message.hidden = card.message === "";
  $("received-x").href = xProfileUrl(card.username);
  document.title = `${card.name} | ひとこと名刺`;

  $("received-vcard").onclick = () => {
    const vcard = buildVcard(card, cardUrlOf(card));
    downloadBlob(new Blob([vcard], { type: "text/vcard;charset=utf-8" }), vcardFileName(card.username));
  };
  $("received-claim").onclick = () => {
    const current = store.load();
    if (current && !sameCard(current, card)) {
      const ok = window.confirm("この端末に保存されている名刺を、この名刺に置き換えます。よろしいですか？");
      if (!ok) return;
    }
    if (!store.save(card)) {
      window.alert("この端末に保存できませんでした。ブラウザの設定（プライベートブラウズなど）を確認してください。");
      return;
    }
    history.replaceState(null, "", "/");
    render();
  };
  showView("view-received");
}

// --- 持ち主の「見せる画面」 ---

function drawQrSvg(container, matrix) {
  const { side, d } = qrPathData(matrix);
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", `0 0 ${side} ${side}`);
  svg.setAttribute("shape-rendering", "crispEdges");
  svg.setAttribute("aria-hidden", "true");
  const bg = document.createElementNS(SVG_NS, "rect");
  bg.setAttribute("width", String(side));
  bg.setAttribute("height", String(side));
  bg.setAttribute("fill", "#fff");
  const path = document.createElementNS(SVG_NS, "path");
  path.setAttribute("fill", "#000");
  path.setAttribute("d", d);
  svg.append(bg, path);
  container.replaceChildren(svg);
}

function drawLine(ctx, text, { y, maxSize, minSize, weight = 400, color = "#1f2933" }) {
  const measure = (t, size) => {
    ctx.font = `${weight} ${size}px ${FONT_FAMILY}`;
    return ctx.measureText(t).width;
  };
  const size = fitFontSize(measure, text, TEXT.width, maxSize, minSize);
  ctx.font = `${weight} ${size}px ${FONT_FAMILY}`;
  ctx.fillStyle = color;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillText(text, IMAGE.width / 2, y, TEXT.width);
  return size;
}

function drawImage(card, matrix) {
  const canvas = document.createElement("canvas");
  canvas.width = IMAGE.width;
  canvas.height = IMAGE.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("この端末では画像を作成できません");
  const layout = layoutQr(matrix.size);

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, IMAGE.width, IMAGE.height);
  ctx.strokeStyle = "#d8d2c4";
  ctx.lineWidth = 4;
  ctx.strokeRect(24, 24, IMAGE.width - 48, IMAGE.height - 48);

  const nameSize = drawLine(ctx, card.name, { y: 180, maxSize: 104, minSize: 48, weight: 700 });
  drawLine(ctx, formatHandle(card.username), { y: 180 + nameSize * 0.75 + 40, maxSize: 52, minSize: 32, color: "#52606d" });
  if (card.message) {
    const measure = (t, size) => {
      ctx.font = `400 ${size}px ${FONT_FAMILY}`;
      return ctx.measureText(t).width;
    };
    const top = 180 + nameSize * 0.75 + 120;
    const bottom = layout.quiet.top - 16;
    let fitted = fitWrappedText(measure, card.message, TEXT.width, 3, 48, 28);
    let lineHeight = Math.round(fitted.size * 1.5);
    while (top + lineHeight * fitted.lines.length > bottom && fitted.size > 20) {
      const size = fitted.size - 2;
      fitted = fitWrappedText(measure, card.message, TEXT.width, 99, size, size);
      lineHeight = Math.round(fitted.size * 1.5);
    }
    ctx.font = `400 ${fitted.size}px ${FONT_FAMILY}`;
    ctx.fillStyle = "#1f2933";
    ctx.textAlign = "center";
    fitted.lines.forEach((line, i) => ctx.fillText(line, IMAGE.width / 2, top + fitted.size + lineHeight * i, TEXT.width));
  }

  // QR の白い余白（4セル以上。ロゴや文字は重ねない）と QR 本体
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(layout.quiet.left, layout.quiet.top, layout.quiet.size, layout.quiet.size);
  const pixels = renderQrPixels(matrix, layout.cell);
  const imageData = ctx.createImageData(pixels.width, pixels.height);
  imageData.data.set(pixels.data);
  ctx.putImageData(imageData, layout.qr.left, layout.qr.top);

  drawLine(ctx, "カメラで読み取ると名刺が開きます", { y: 1568, maxSize: 40, minSize: 24, weight: 700 });
  return canvas;
}

function toPngBlob(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("画像を作成できませんでした"))), "image/png");
  });
}

async function saveImage(card, matrix) {
  const status = $("owner-image-status");
  try {
    const blob = await toPngBlob(drawImage(card, matrix));
    const fileName = imageFileName(card.username);
    const file = typeof File === "function" ? new File([blob], fileName, { type: "image/png" }) : null;
    if (file && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file] });
        status.textContent = "共有シートから「画像を保存」を選ぶと写真に保存できます。";
        return;
      } catch (error) {
        if (error?.name === "AbortError") return;
        // 共有できない場合はダウンロードに切り替える
      }
    }
    downloadBlob(blob, fileName);
    status.textContent = "画像をダウンロードしました。写真アプリに保存されない場合は、ファイル（ダウンロード）から開いて保存してください。";
  } catch {
    status.textContent = "画像を作成できませんでした。もう一度お試しください。";
  }
}

async function renderOwner(card, { justCreated = false } = {}) {
  $("owner-name").textContent = card.name;
  $("owner-handle").textContent = formatHandle(card.username);
  $("owner-image-status").textContent = "";
  $("owner-a2hs").hidden = !justCreated;
  const url = cardUrlOf(card);
  $("owner-link").href = url;
  $("owner-link").textContent = url;
  const temporary = $("owner-temporary");
  temporary.hidden = !isTemporaryHost(location.hostname);
  temporary.textContent = temporary.hidden
    ? ""
    : `いま開いている ${location.host} は確認用（プレビューや手元）の URL です。配る QR は、本番の URL で開いて作ってください。`;
  document.title = "ひとこと名刺";
  showView("view-owner");

  $("owner-edit").onclick = () => renderSetup(card);
  const saveButton = $("owner-save-image");
  saveButton.disabled = true;
  $("owner-qr").replaceChildren();
  try {
    const qrcode = await loadQrcode();
    const matrix = buildQrMatrix(qrcode, url);
    drawQrSvg($("owner-qr"), matrix);
    saveButton.disabled = false;
    saveButton.onclick = () => saveImage(card, matrix);
  } catch {
    $("owner-image-status").textContent = "QR コードを作成できませんでした。ページを再読み込みしてください。";
  }
}

// --- 初回設定・編集 ---

function setFieldError(field, message) {
  const el = $(`error-${field}`);
  const input = $(`input-${field}`);
  el.textContent = message ?? "";
  el.hidden = !message;
  if (message) input.setAttribute("aria-invalid", "true");
  else input.removeAttribute("aria-invalid");
}

function updateCount() {
  $("count-message").textContent = String([...$("input-message").value.trim()].length);
}

function renderSetup(existing = null) {
  const form = $("setup-form");
  $("setup-heading").textContent = existing ? "名刺を編集する" : "ひとこと名刺を作る";
  $("input-name").value = existing?.name ?? "";
  $("input-message").value = existing?.message ?? "";
  $("input-username").value = existing?.username ?? "";
  for (const field of ["name", "message", "username"]) setFieldError(field, null);
  $("setup-status").hidden = true;
  updateCount();
  const cancel = $("setup-cancel");
  cancel.hidden = !existing;
  cancel.onclick = () => renderOwner(existing);
  document.title = "ひとこと名刺";
  showView("view-setup");

  form.onsubmit = (event) => {
    event.preventDefault();
    const result = validateCard({
      name: $("input-name").value,
      message: $("input-message").value,
      username: $("input-username").value,
    });
    for (const field of ["name", "message", "username"]) setFieldError(field, result.ok ? null : result.errors[field]);
    if (!result.ok) {
      const first = ["name", "message", "username"].find((f) => result.errors[f]);
      $(`input-${first}`).focus();
      return;
    }
    if (!store.save(result.card)) {
      const status = $("setup-status");
      status.textContent = "この端末に保存できませんでした。ブラウザの設定（プライベートブラウズなど）を確認してください。";
      status.hidden = false;
      return;
    }
    renderOwner(result.card, { justCreated: !existing });
  };
}

// --- 振り分け ---

function render() {
  const route = parseHash(location.hash);
  if (route.kind === "card") return renderReceived(route.card);
  if (route.kind === "invalid") {
    document.title = "ひとこと名刺";
    return showView("view-invalid");
  }
  const saved = store.load();
  if (saved) return renderOwner(saved);
  return renderSetup();
}

$("input-message").addEventListener("input", updateCount);
$("owner-a2hs-close").addEventListener("click", () => {
  $("owner-a2hs").hidden = true;
});
window.addEventListener("hashchange", render);
render();
