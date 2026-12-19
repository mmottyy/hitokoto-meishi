# hitokoto-meishi

[workers-app-factory](https://github.com/mmottyy/workers-app-factory) から作った Web アプリです。
Cloudflare Workers（静的アセット）で動き、`main` にマージすると自動で公開されます。

ひとこと名刺：対面で QR を見せ、相手が名刺を確認して X のプロフィールを開けるようにする1人用のデジタル名刺です。仕様は [docs/meishi-spec.md](docs/meishi-spec.md)。

- 公開 URL：https://hitokoto-meishi.rough-moon-2a09.workers.dev/
- 名刺画像（本人用）：公開 URL の `/qr.html`（`/qr` に転送されます）
- 作りたいものの説明：Issue の「アプリの依頼」テンプレートに書きます
- 開発の流れ：[docs/WORKFLOW.md](docs/WORKFLOW.md)
- 初回の設定：[docs/SETUP.md](docs/SETUP.md)
- API やデータベースを足す：[docs/ADD_API.md](docs/ADD_API.md)

## 手元で動かす

```sh
npm install
npm run dev    # http://localhost:8787
npm test       # HTML の検査とテスト
```

## 名刺の内容を変える

`public/index.html` の1か所だけを書き換えます。`/qr.html` は名刺ページを読み取って画像を作るので、二重に直す必要はありません。

| 変えるもの | 場所 |
| --- | --- |
| 表示名（1〜14文字） | `data-meishi="name"` の要素 |
| @ユーザー名（@ を1つ付ける） | `data-meishi="handle"` の要素 |
| ひとこと（1〜22文字） | `data-meishi="message"` の要素 |
| X のリンク | `data-meishi="link"` の `href`（`https://x.com/<ユーザー名>`。@ユーザー名と完全一致させる） |
| 本番 URL（QR に入る URL） | `<link rel="canonical">` の `href`（https のルート URL、84バイトまで） |
| 「見本」の印 | `data-meishi-sample` の行。本物の値にしたら消す |

`npm test` が、文字数・X の ID・リンクの一致・本番 URL の形式を確認します。変えたら `/qr.html` から画像を保存し直してください。
