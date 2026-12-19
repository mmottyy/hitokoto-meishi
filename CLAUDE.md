@AGENTS.md

## Claude Code 向けの補足

- 作業は新しいブランチで行い、`main` には直接 push しない。
- 依頼が Issue 番号で来たら、その Issue の内容（目的・使う人・機能・完成の条件）を読んでから実装する。
- `package.json` の `name` がまだ `workers-app-factory` なら、最初に `npm run init-app -- <リポジトリ名> "<アプリの表示名>"` を実行する（通常は GitHub Actions が済ませている）。
- テンプレートのサンプル（タップカウンター）は、依頼されたアプリに置き換える。`public/lib/counter.js` と `tests/counter.test.js` も、新しいロジックとそのテストに差し替える。
- 実装が終わったら `npm test` を実行し、通ってから PR を作る。PR の本文は `.github/pull_request_template.md` に沿って書き、プレビュー URL で人が確認すべき点を具体的に挙げる。
- PR を作ったら作業は終わり。マージは人がする。
- Codex のレビューで指摘が来たら、同じブランチで修正して push する。指摘に同意できない場合は、理由を PR にコメントする。
