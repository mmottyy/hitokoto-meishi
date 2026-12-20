# hitokoto-meishi

[workers-app-factory](https://github.com/mmottyy/workers-app-factory) から作った Web アプリです。
Cloudflare Workers（静的アセット）で動き、`main` にマージすると自動で公開されます。

ひとこと名刺：自分の名刺（表示名・ひとこと・X のユーザー名）を作り、対面で QR を見せて相手に X でつながってもらうための Web アプリです。名刺の中身はサーバーにもリポジトリにも置かず、持ち主のスマホと QR の URL（`#` 以降）にだけ入ります。仕様は [docs/meishi-spec.md](docs/meishi-spec.md)。

- 公開 URL：https://hitokoto-meishi.rough-moon-2a09.workers.dev/ （開くと初回設定 → 自分の QR を見せる画面）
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
