// サンプルのロジック（public/lib/counter.js）のテスト。
// アプリを作り替えたら、lib/ の新しいロジックに合わせてこのファイルも書き換えます。
import { describe, expect, it } from "vitest";
import {
  MAX_COUNT,
  createStore,
  getLocalStorage,
  nextCount,
  parseStoredCount,
} from "../public/lib/counter.js";

function memoryStorage() {
  const data = new Map();
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: (k) => data.delete(k),
  };
}

const brokenStorage = {
  getItem() {
    throw new Error("denied");
  },
  setItem() {
    throw new Error("quota");
  },
  removeItem() {
    throw new Error("denied");
  },
};

describe("nextCount", () => {
  it("足し引きする", () => {
    expect(nextCount(3, 1)).toBe(4);
    expect(nextCount(3, -1)).toBe(2);
  });

  it("範囲の外に出ない", () => {
    expect(nextCount(0, -1)).toBe(0);
    expect(nextCount(MAX_COUNT, 1)).toBe(MAX_COUNT);
    expect(nextCount(5, 10, { min: 0, max: 8 })).toBe(8);
  });

  it("おかしな入力でも数を返す", () => {
    expect(nextCount(Number.NaN, 1)).toBe(1);
    expect(nextCount(2, Number.NaN)).toBe(2);
    expect(nextCount(1.9, 1)).toBe(2);
  });
});

describe("parseStoredCount", () => {
  it("保存された数を読む", () => {
    expect(parseStoredCount("42")).toBe(42);
  });

  it("空・壊れた値・範囲外は既定値にする", () => {
    for (const raw of [null, undefined, "", "abc", "1.5", "-1", String(MAX_COUNT + 1)]) {
      expect(parseStoredCount(raw)).toBe(0);
    }
    expect(parseStoredCount("abc", 7)).toBe(7);
  });
});

describe("createStore", () => {
  it("読み書きと削除ができる", () => {
    const store = createStore(memoryStorage(), "k");
    expect(store.read()).toBeNull();
    expect(store.write(5)).toBe(true);
    expect(store.read()).toBe("5");
    expect(store.remove()).toBe(true);
    expect(store.read()).toBeNull();
  });

  it("保存先が例外を投げても止まらない", () => {
    const store = createStore(brokenStorage, "k");
    expect(store.read()).toBeNull();
    expect(store.write(1)).toBe(false);
    expect(store.remove()).toBe(false);
  });

  it("保存先がなくても止まらない", () => {
    const store = createStore(null, "k");
    expect(store.read()).toBeNull();
    expect(store.write(1)).toBe(false);
    expect(store.remove()).toBe(false);
  });
});

describe("getLocalStorage", () => {
  it("取り出すときに例外が出たら null", () => {
    const win = {
      get localStorage() {
        throw new Error("SecurityError");
      },
    };
    expect(getLocalStorage(win)).toBeNull();
    expect(getLocalStorage(undefined)).toBeNull();
  });
});
