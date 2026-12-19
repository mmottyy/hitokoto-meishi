// 画面のつなぎ込み。計算や保存形式などのロジックは lib/ に置きます。
import { createStore, getLocalStorage, nextCount, parseStoredCount } from "./lib/counter.js";

// 保存形式を変えるときはキーの末尾（v1）を上げ、古いキーの読み込みも残します。
const store = createStore(getLocalStorage(globalThis), "app:count:v1");

const countEl = document.getElementById("count");
let count = parseStoredCount(store.read());

function render() {
  countEl.textContent = String(count);
}

function update(value) {
  count = value;
  store.write(count);
  render();
}

document.getElementById("increment").addEventListener("click", () => update(nextCount(count, 1)));
document.getElementById("decrement").addEventListener("click", () => update(nextCount(count, -1)));
document.getElementById("reset").addEventListener("click", () => {
  count = 0;
  store.remove();
  render();
});

render();
