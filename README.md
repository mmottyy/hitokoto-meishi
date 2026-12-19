# workers-app-factory

スマホから、アイデアを公開アプリにするためのテンプレートです。

Claude Code が実装して PR を作り、Codex がレビューし、スマホでマージすると Cloudflare Workers に自動で公開されます。サーバーは要りません。このテンプレートから1本ずつ、小さなアプリを量産していくための土台です。

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/mmottyy/workers-app-factory)

## できること

- **サーバーなしで公開**：Cloudflare Workers の静的アセットで動きます。ビルド不要の素の HTML / CSS / JavaScript なので、ファイルを置くだけで公開されます。
- **AI の分業が最初から設定済み**：Claude Code 向けの [CLAUDE.md](CLAUDE.md) と、実装・レビューの共通ルール [AGENTS.md](AGENTS.md)（Codex のレビュー観点つき）が入っています。
- **「本番だけ壊れる」を PR の段階で止める**：CSP に引っかかるインラインスクリプト、ファイルや import の参照切れ、秘密情報の混入をテストで検出します。
- **テストに通らないと公開されない**：デプロイコマンドが `npm test && wrangler deploy` です。
- **名前合わせは自動**：テンプレートから作ると、最初の push で Worker 名・表示名・README をリポジトリ名に合わせます。
- **あとから API とデータベースを足せる**：同じ Worker に API と D1 を足す手順を [docs/ADD_API.md](docs/ADD_API.md) にまとめています。

## 流れ

```mermaid
flowchart LR
    A["Issue に依頼を書く（スマホ）"] --> B["Claude Code が実装して PR"]
    B --> C["CI がテスト"]
    B --> D["Codex がレビュー"]
    B --> E["Cloudflare がプレビュー URL"]
    C --> F["スマホで確認してマージ"]
    D --> F
    E --> F
    F --> G["Cloudflare Workers に自動公開"]
```

## はじめかた

1. **新しいアプリのリポジトリを作る**：上の「Deploy to Cloudflare」ボタンか、「Use this template」から。→ [docs/SETUP.md](docs/SETUP.md)
2. **Claude Code と Codex をつなぐ**（一度だけ）→ [docs/SETUP.md](docs/SETUP.md)
3. **Issue に依頼を書いて Claude に渡す** → [docs/WORKFLOW.md](docs/WORKFLOW.md)

## 中身

```text
.
├── public/                 公開するファイル（ここがそのままサイトになる）
│   ├── index.html          サンプル（タップカウンター）。依頼したアプリに置き換わる
│   ├── app.js / style.css
│   ├── lib/                画面に依存しないロジック（テストの対象）
│   ├── _headers            セキュリティヘッダー（CSP）
│   └── 404.html
├── tests/                  Vitest のテストと、公開ファイルの点検
├── wrangler.jsonc          Cloudflare の設定
├── AGENTS.md               実装・レビューの共通ルール（Codex のレビュー観点を含む）
├── CLAUDE.md               Claude Code 向けの補足
├── scripts/init-app.mjs    テンプレートからの初期化
├── docs/                   初回の設定・開発の流れ・API と D1 の足し方
└── .github/                CI、初期化の自動実行、PR と Issue のテンプレート
```

## 手元で動かす

```sh
npm install
npm run dev     # http://localhost:8787
npm test        # HTML の検査（html-validate）とテスト（Vitest）
npm run check   # テスト + Cloudflare 設定の検証（デプロイはしない）
```

## 関連

- [ai-autodeploy-loop](https://github.com/mmottyy/ai-autodeploy-loop)：常駐サーバーの上で、AI が自分でアプリを育て続けるための自動デプロイの仕組みです。こちらの workers-app-factory は、サーバーなしで「数を作る」ためのテンプレートです。

## ライセンス

[MIT](LICENSE)

---

### English summary

A template for shipping small web apps from your phone. Claude Code implements a feature and opens a pull request, Codex reviews it, you merge from your phone, and Cloudflare Workers (static assets) deploys it automatically, with no servers to run. It includes agent instructions (`CLAUDE.md`, `AGENTS.md` with Codex review rules), CI, checks that catch CSP-breaking inline scripts, broken references and leaked secrets, automatic renaming on first push, and a guide for adding an API and a D1 database. Docs are in Japanese.
