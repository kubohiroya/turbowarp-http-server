# Respond Hello over HTTP

[TurboWarp Plus Editorで開く](https://kubohiroya.github.io/turbowarp-plus-editor/editor.html?lang=ja&project_url=https%3A%2F%2Fkubohiroya.github.io%2Fturbowarp-http-server%2Fsamples%2Frespond-hello-http.sb3) · [SB3](https://kubohiroya.github.io/turbowarp-http-server/samples/respond-hello-http.sb3)

## 手順と期待結果

repoをcloneし依存install後 `node dist/cli.js --host 127.0.0.1 --port 8787`。SB3の緑旗→C→Sでtrue。別ターミナルで `curl http://127.0.0.1:8787/hello` とすると `Hello from TurboWarp`。Xで切断しCLIをCtrl+Cで停止。再実行は緑旗から。bridge URLは非表示変数に保存し、公開SB3にはloopbackだけを使用。

## 要件

Node.js 24以上とこのrepoのCLI bridge（依存hono/@hono/node-server/wsをinstall）。別端末へ公開せず127.0.0.1で起動。Pages自体は静的ホスティングでHTTP serverを動かしません。HTTPS Editorからws loopbackへのアクセスはブラウザのローカルネットワーク許可/混在コンテンツ規則に従います。必要ならローカルEditorまたは信頼済みwss bridgeを使用。

## 未検証範囲

外部ホスト・TLS/wss設定・各ブラウザのローカルネットワーク許可・認証・本番公開は未検証。

自動検証は無音（browser `--mute-audio`）で実施し、音声再生・カメラ・外部サービスを自動起動しません。


このデモは `when HTTP request received` hat で受け、`respond with text` で返します。0.11.0 以前の拡張では、この hat が動かず504になります。

# Message board

[TurboWarp Plus Editorで開く](https://kubohiroya.github.io/turbowarp-plus-editor/editor.html?lang=ja&project_url=https%3A%2F%2Fkubohiroya.github.io%2Fturbowarp-http-server%2Fsamples%2Fmessage-board.sb3) · [SB3](https://kubohiroya.github.io/turbowarp-http-server/samples/message-board.sb3)

名前とメッセージを投稿し、一覧で見る掲示板です。手元のTurboWarpで動かし、同じブロックをCloudflare Workers向けに変換して公開できます。

| ハット | 動作 |
| --- | --- |
| `GET /` | 保存した投稿を、`HTML`ブロックで一覧にして返す |
| `POST /posts` | 投稿をSchemaで検査し、1件ずつ別のkeyで保存する |

- 1件ごとに別のkeyへ保存するので、同時に投稿しても消えません。全部を1つの値にまとめると、後の投稿が前の投稿を上書きすることがあります。
- 投稿は、`HTML`ブロックがescapeするため、`<script>`などを書かれても文字として表示されます。
- keyは「2000年からの日数＋要求の番号」です。文字の順に並ぶよう、日数に100000を足して桁をそろえます。
- 投稿は40件までです。一覧は投稿1件につきD1を1回読み、無料プランのWorkerは1回の要求でD1を50回までしか使えないためです。
- `for each`の上限（100）を超えると一覧は空になります。件数の上限を増やすときは、この値も増やします。

## 手元で動かす

1. repoをcloneして依存をinstallし、`node dist/cli.js --host 127.0.0.1 --port 8787`を起動する
2. SB3を開き、緑の旗を押す
3. ブラウザーで http://127.0.0.1:8787/ を開いて投稿する。投稿は、TurboWarpを開いているブラウザーに残る
4. `X`keyで切断し、CLIをCtrl+Cで止める

## Cloudflareで公開する

```bash
node dist/cli.js compile \
  --input samples/message-board/project.json \
  --manifest-lock samples/message-board/compiler/manifest-lock.json \
  --target cloudflare-workers \
  --name my-board \
  --output ./my-board
cd my-board
npm install
npx wrangler login
cd ..
node dist/cli.js deploy --directory ./my-board --dry-run
node dist/cli.js deploy --directory ./my-board
```

自分で変えたSB3を使うときは、`unzip -p my-board.sb3 project.json > project.json`で取り出し、`--input`に渡します。公開する前に手元で試すには、`my-board`で`npx wrangler d1 migrations apply my-board-db --local`、`npx wrangler dev`の順に実行します。

**この掲示板にはログインがありません。** addressを知っている人なら誰でも読み書きできます。投稿を消すブロックもないので、全部消すときは`my-board`で次を実行します。消した投稿は戻せません。

```bash
npx wrangler d1 execute my-board-db --remote --command "DELETE FROM kvs WHERE namespace = 'posts'"
```

公開をやめる手順は[README](../README.ja.md#cloudflare-に公開する)にあります。

## 確認済みと未検証

`tests/message-board-sample.test.ts`が、Scratch VMと変換後のアプリに同じ要求を送り、応答が一致することを確かめます。実際のCloudflareへの公開は未検証です。

## 編集と再生成

各ディレクトリの`project.json`とSVGが編集元、`manifest.json` は配信/依存/確認条件です。Node.jsは`.nvmrc`を使用し `node scripts/build-samples.mjs`、`node scripts/build-samples.mjs --check`、`node --test scripts/verify-samples.mjs`、`node scripts/prepare-pages.mjs` で生成・検査します。ZIP日時/エントリー順は固定。SB3のJSは配布JSをそのまま使うため、TurboWarp Plus Editorでは確認画面なしに開きます。

`dependencies/`は、npmで公開した`@kubohiroya/turbowarp-kvs`と`@kubohiroya/turbowarp-structured-data`（どちらもMPL-2.0）の配布JSです。版とchecksumは`manifest.json`に書きます。`message-board/compiler/`は、同じ版の変換用manifestとlockです。更新するときは両方を同じ版にそろえます。

## ロールバック

PRをrevertしPagesを再公開します。本体distと既定フラグを変更しません。
