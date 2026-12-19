# API とデータベース（D1）を足す

最初は `public/` のファイルだけで動く静的アプリです。端末をまたいでデータを共有したい、秘密の API キーを使いたい、などが出てきたら、同じ Worker に API を足します。サーバーは要りません。

> Claude に頼むときは「docs/ADD_API.md の手順で、メモを保存する API を足して」のように伝えると、この形で作ります。

## 1. API を足す

`/api/` で始まるリクエストだけを Worker のコードで処理し、それ以外はこれまでどおり `public/` のファイルを返す形にします。

`wrangler.jsonc`（`main`・`binding`・`run_worker_first` を追加）:

```jsonc
{
  "$schema": "./node_modules/wrangler/config-schema.json",
  "name": "<アプリ名>",
  "compatibility_date": "2026-12-17",
  "main": "./src/worker.js",
  "assets": {
    "directory": "./public",
    "binding": "ASSETS",
    "not_found_handling": "404-page",
    "run_worker_first": ["/api/*"]
  }
}
```

`src/worker.js`:

```js
// /api/ で始まるリクエストだけがここに来ます（wrangler.jsonc の run_worker_first）。
// それ以外は public/ のファイルがそのまま返ります。
export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/health") {
      return Response.json({ ok: true });
    }

    if (url.pathname.startsWith("/api/")) {
      return Response.json({ error: "Not Found" }, { status: 404 });
    }
    // 念のため：/api/ 以外が来たら静的ファイル（なければ 404.html）を返す
    return env.ASSETS.fetch(request);
  },
};
```

画面からは `fetch("/api/health")` のように同じドメインへ通信するので、`public/_headers` の CSP（`connect-src 'self'`）を変える必要はありません。

## 2. データベース（D1）を足す

### 2-1. データベースを作る（一度だけ、人がやる）

Cloudflare のダッシュボードで「Storage & databases」→「D1」→ 作成 を選び、`<アプリ名>-db` のような名前で作ります。作成後に表示される **Database ID** をコピーして、Claude への依頼に貼ってください（ID は秘密情報ではないので、リポジトリに書いて大丈夫です）。

### 2-2. 設定とテーブル定義

`wrangler.jsonc` に追加:

```jsonc
  "d1_databases": [
    {
      "binding": "DB",
      "database_name": "<アプリ名>-db",
      "database_id": "<コピーした Database ID>"
    }
  ]
```

`migrations/0001_create_notes.sql`（テーブルの定義。変更するときは 0002, 0003… と新しいファイルを足す）:

```sql
CREATE TABLE IF NOT EXISTS notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  text TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
```

`package.json` の `deploy` を、テーブルの更新を先に流す形にします:

```json
"deploy": "npm test && wrangler d1 migrations apply DB --remote && wrangler deploy"
```

### 2-3. API から使う

`src/worker.js` の `/api/` の分岐に追加:

```js
if (url.pathname === "/api/notes") {
  if (request.method === "GET") {
    const { results } = await env.DB.prepare(
      "SELECT id, text, created_at FROM notes ORDER BY id DESC LIMIT 50",
    ).all();
    return Response.json(results);
  }
  if (request.method === "POST") {
    const body = await request.json().catch(() => null);
    const text = typeof body?.text === "string" ? body.text.trim().slice(0, 500) : "";
    if (!text) return Response.json({ error: "text は必須です" }, { status: 400 });
    // 値は必ず bind() で渡す（SQL の文字列に直接つなげない）
    await env.DB.prepare("INSERT INTO notes (text) VALUES (?)").bind(text).run();
    return Response.json({ ok: true }, { status: 201 });
  }
  return new Response("Method Not Allowed", { status: 405, headers: { Allow: "GET, POST" } });
}
```

### 2-4. 手元で試す

```sh
npx wrangler d1 migrations apply DB --local   # 手元のデータベースにテーブルを作る
npm run dev                                   # http://localhost:8787/api/notes
```

## 3. 秘密の値（API キーなど）を使う

外部サービスのキーは、Cloudflare のダッシュボードで Worker の Settings →「Variables and Secrets」にシークレットとして登録し、Worker のコードで `env.<名前>` として読みます。`public/` やリポジトリには書きません。手元で試すときは `.dev.vars` に書きます（`.gitignore` 済み）。

## 注意

- ログインがない API は誰でも呼べます。書き込みを受け付ける API には、文字数の上限や入力のチェックを入れてください。
- 個人情報を保存するアプリにする場合は、何を保存するかを先に決め、Issue に書いておくと安全です。
