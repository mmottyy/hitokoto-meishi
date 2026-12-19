// 画面（DOM）に依存しない処理をここに置き、tests/ でテストします。
// アプリを作り替えるときは、このファイルごと置き換えて構いません。

export const MIN_COUNT = 0;
export const MAX_COUNT = 9999;

/** 現在の数に delta を足し、min〜max の範囲に収めた整数を返す */
export function nextCount(current, delta, { min = MIN_COUNT, max = MAX_COUNT } = {}) {
  const base = Number.isFinite(current) ? current : min;
  const step = Number.isFinite(delta) ? delta : 0;
  return Math.min(max, Math.max(min, Math.trunc(base + step)));
}

/** 保存されていた文字列を数に戻す。空・壊れた値・範囲外なら fallback を返す */
export function parseStoredCount(raw, fallback = MIN_COUNT) {
  if (raw === null || raw === undefined || raw === "") return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < MIN_COUNT || n > MAX_COUNT) return fallback;
  return n;
}

/** localStorage を取り出す。使えない環境（一部のプライベートモードなど）では null */
export function getLocalStorage(win) {
  try {
    return win?.localStorage ?? null;
  } catch {
    return null;
  }
}

/**
 * 保存先の読み書きを例外なしで行う小さな入れ物。
 * 保存できない環境でも画面は動き続け、数はページを閉じると消えるだけになる。
 */
export function createStore(storage, key) {
  return {
    read() {
      try {
        return storage?.getItem(key) ?? null;
      } catch {
        return null;
      }
    },
    write(value) {
      try {
        if (!storage) return false;
        storage.setItem(key, String(value));
        return true;
      } catch {
        return false;
      }
    },
    remove() {
      try {
        if (!storage) return false;
        storage.removeItem(key);
        return true;
      } catch {
        return false;
      }
    },
  };
}
