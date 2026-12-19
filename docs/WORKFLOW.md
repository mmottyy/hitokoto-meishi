# 1本作る流れ（スマホ中心）

```mermaid
sequenceDiagram
    actor 人 as 人（スマホ）
    participant GH as GitHub
    participant Claude as Claude Code
    participant Codex
    participant CF as Cloudflare Workers

    人->>GH: Issue に依頼を書く
    人->>Claude: 「Issue #1 を実装して PR を作って」
    Claude->>GH: ブランチを作り、実装・テストして PR
    GH->>GH: CI（npm test）
    CF->>GH: プレビュー URL をコメント
    Codex->>GH: レビュー
    人->>GH: プレビューを確認してマージ
    GH->>CF: main に入ると自動デプロイ（テスト → 公開）
```

## 手順

1. **依頼を書く**　GitHub の Issues → New issue →「アプリの依頼」を選び、目的・機能・完成の条件を書きます。うまく書けなくても大丈夫です。最初は機能を少なめにするのがコツです。
2. **Claude に渡す**　Claude Code（web またはスマホアプリ）でリポジトリを選び、「Issue #1 を実装して PR を作って」と頼みます。Claude は [CLAUDE.md](../CLAUDE.md) のルールに沿って作業し、`npm test` が通ってから PR を作ります。
3. **PR に3つ届くのを待つ**
   - CI：テストの結果（緑のチェックなら OK）
   - Cloudflare：プレビュー URL のコメント（本番に影響しない確認用の URL）
   - Codex：レビュー（指摘がなければ問題なし）
4. **指摘に対応する**　Codex の指摘があれば、Claude に「PR の Codex の指摘に対応して」と頼みます。同じ PR に修正が積まれ、プレビュー URL も更新されます。
5. **プレビューで確認する**　スマホでプレビュー URL を開き、PR の「プレビューで確認してほしいこと」をチェックします。
6. **マージする**　問題なければ Merge。Cloudflare が `npm run deploy`（テスト → 公開）を実行し、1〜2分で本番の URL に反映されます。

## うまく回すコツ

- 1つの PR は1つの目的にします。「ついでに」は次の Issue に分けます。
- 見た目の好みは、プレビューを見てから Issue にコメントで足すほうが早いです。
- 同じ指摘が何度も出るなら、[AGENTS.md](../AGENTS.md) のルールに足します。次から Claude も Codex もそれに従います。
- データを保存するアプリは、まずブラウザの保存（localStorage）で作り、端末をまたいで共有したくなったら [ADD_API.md](ADD_API.md) でデータベースを足します。
