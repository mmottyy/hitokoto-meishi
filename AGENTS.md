# AGENTS.md

このリポジトリは、Cloudflare Workers（静的アセット）で公開する小さな Web アプリです。
Claude Code が実装して PR を作り、Codex がレビューし、人がスマホでマージすると、Cloudflare が自動でデプロイします。
このファイルは実装する側（Claude Code・Codex）とレビューする側（Codex）の共通ルールです。

## 構成

- `public/` … 公開するファイル。ここに置いたものは、ビルドなしでそのまま世界に公開されます。
  - `index.html` / `style.css` / `app.js` … 画面と、画面のつなぎ込み
  - `lib/` … 画面（DOM）に依存しない処理（計算・変換・保存形式など）。テストの対象
  - `_headers` … セキュリティヘッダー（CSP）
  - `404.html` … 見つからない URL のときのページ
- `tests/` … Vitest のテスト。`site.test.js` は公開ファイルと設定の点検で、アプリを作り替えてもそのまま使います
- `wrangler.jsonc` … Cloudflare の設定
- `docs/` … 初回の設定、開発の流れ、API とデータベースの足し方
- `scripts/init-app.mjs` … テンプレートからの初期化（通常は GitHub Actions が自動で実行）

## コマンド

- `npm install` … 準備
- `npm test` … HTML の検査（html-validate）とテスト（Vitest）。PR を出す前に必ず通す
- `npm run dev` … 手元で動かす（http://localhost:8787）
- `npm run check` … テストと Cloudflare 設定の検証（デプロイはしない）
- デプロイは Cloudflare（Workers Builds）が `main` へのマージ時に行います。手でデプロイしないでください

## 実装のルール

1. ビルド不要の素の HTML / CSS / JavaScript（ES Modules）で書く。フレームワークやバンドラーは、必要な理由を PR に書ける場合だけ入れる。
2. 画面に依存しないロジックは `public/lib/` に純粋な関数として置き、`tests/` にテストを書く。
3. JavaScript はすべて外部ファイルにする。インラインの `<script>` や `onclick` 属性は、CSP によって本番だけ動かなくなる。
4. ユーザー入力や保存データを画面に出すときは `textContent` を使う。`innerHTML` に入れない。
5. `localStorage` などの保存は、読み書きを例外で止めない（`public/lib/counter.js` の `createStore` を参考にする）。保存形式を変えるときは、キーの版（`:v1` など）を上げ、古いデータを読み込めるようにする。
6. 外部の CDN・API・フォントを使うときは、`public/_headers` の CSP に必要なドメインだけを足し、PR に理由を書く。
7. スマホで使う前提で作る。横幅 360px で崩れず、ボタンは指で押しやすい大きさにする。
8. API キー・トークン・パスワードは `public/` にもリポジトリにも置かない。必要になったら `docs/ADD_API.md` の手順で Worker 側に移し、Cloudflare のシークレットにする。
9. `wrangler.jsonc` の `name` と `assets.directory` は、依頼がない限り変えない（デプロイ先が変わる）。
10. 1つの PR は1つの目的にする。依頼にないリファクタリングや大きな変更は混ぜない。

## Code Review Rules

レビューコメントは日本語で書く。以下に当てはまるものは P1 として指摘する。

### 公開ファイルと秘密情報

- `public/` 以下は誰でも読める。API キー、トークン、パスワード、個人情報が含まれていたら指摘する。

### CSP で本番だけ壊れる変更

- インラインの `<script>`、`onclick` などのイベント属性、`javascript:` URL を追加していたら指摘する。手元のファイル表示では動いても、`public/_headers` の CSP で本番だけ動かなくなる。
- 外部ドメインのスクリプト・スタイル・フォント・通信を追加したのに、`public/_headers` の CSP を更新していない場合も指摘する。

### XSS

- ユーザー入力、URL パラメーター、保存データを `innerHTML`・`outerHTML`・`insertAdjacentHTML`・`document.write` に渡していたら指摘し、`textContent` か要素の組み立てに直すよう提案する。

### 保存データの互換性

- `localStorage` などの保存形式（キー名・構造）を変えているのに、既存データの読み込みや移行がない場合は指摘する。利用者が貯めたデータが消える。

### テストとデプロイ設定

- `public/lib/` のロジックを変えたのに、`tests/` のテストが追加・更新されていない場合は指摘する。
- `wrangler.jsonc` の `name` や `assets.directory` を変える変更は、デプロイ先が変わるため、PR に理由がなければ指摘する。
