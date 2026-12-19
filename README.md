# hitokoto-meishi

[workers-app-factory](https://github.com/mmottyy/workers-app-factory) から作った Web アプリです。
Cloudflare Workers（静的アセット）で動き、`main` にマージすると自動で公開されます。

- 公開 URL：`https://hitokoto-meishi.<あなたのサブドメイン>.workers.dev`（Cloudflare の Workers & Pages 画面で確認できます）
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
