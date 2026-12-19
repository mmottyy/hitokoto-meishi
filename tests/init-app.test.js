// 初期化スクリプト（scripts/init-app.mjs）のテスト。一時フォルダに作ったミニ構成で動かします。
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parse } from "jsonc-parser";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { TEMPLATE_NAME, TEMPLATE_TITLE, initApp, toWorkerName } from "../scripts/init-app.mjs";

describe("toWorkerName", () => {
  it("Worker 名に使える形へ整える", () => {
    expect(toWorkerName("leisure-menu")).toBe("leisure-menu");
    expect(toWorkerName("My_App.v2")).toBe("my-app-v2");
    expect(toWorkerName("--Hello  World--")).toBe("hello-world");
    expect(toWorkerName("a".repeat(80))).toHaveLength(63);
  });

  it("英数字がなければエラー", () => {
    expect(() => toWorkerName("余暇")).toThrow();
    expect(() => toWorkerName("")).toThrow();
  });
});

describe("initApp", () => {
  let root;

  function setup({ workerName = TEMPLATE_NAME } = {}) {
    mkdirSync(join(root, "public"), { recursive: true });
    mkdirSync(join(root, "scripts", "templates"), { recursive: true });
    writeFileSync(join(root, "package.json"), JSON.stringify({ name: TEMPLATE_NAME, private: true }));
    writeFileSync(
      join(root, "wrangler.jsonc"),
      `{\n  // コメントは残る\n  "name": "${workerName}",\n  "assets": { "directory": "./public" }\n}\n`,
    );
    writeFileSync(join(root, "public", "index.html"), `<title>${TEMPLATE_TITLE}</title><h1>${TEMPLATE_TITLE}</h1>`);
    writeFileSync(join(root, "scripts", "templates", "APP_README.md"), "# {{title}}\n{{name}}\n");
    writeFileSync(join(root, "README.md"), "テンプレートの README");
  }

  const readText = (...p) => readFileSync(join(root, ...p), "utf8");

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "init-app-"));
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it("名前・表示名・README を置き換える", () => {
    setup();
    const result = initApp({ root, name: "leisure-menu", title: "余暇<メニュー>" });
    expect(result.skipped).toBe(false);

    const wrangler = readText("wrangler.jsonc");
    expect(parse(wrangler).name).toBe("leisure-menu");
    expect(wrangler).toContain("// コメントは残る");
    expect(JSON.parse(readText("package.json")).name).toBe("leisure-menu");
    expect(readText("public", "index.html")).toBe(
      "<title>余暇&#60;メニュー&#62;</title><h1>余暇&#60;メニュー&#62;</h1>",
    );
    expect(readText("README.md")).toBe("# 余暇<メニュー>\nleisure-menu\n");
  });

  it("Cloudflare が設定済みの Worker 名は変えない", () => {
    setup({ workerName: "chosen-on-cloudflare" });
    const result = initApp({ root, name: "Repo_Name" });
    expect(result.workerName).toBe("chosen-on-cloudflare");
    expect(parse(readText("wrangler.jsonc")).name).toBe("chosen-on-cloudflare");
    expect(JSON.parse(readText("package.json")).name).toBe("chosen-on-cloudflare");
  });

  it("2回目は何もしない", () => {
    setup();
    initApp({ root, name: "first" });
    const result = initApp({ root, name: "second" });
    expect(result.skipped).toBe(true);
    expect(parse(readText("wrangler.jsonc")).name).toBe("first");
  });
});
