# TurboWarp → Cloudflare Workers/Hono コンパイラ設計

Issue #13のMVPとして、TurboWarpのHTTP handlerまたはDeploy IR v2から、Cloudflare Workers上で動作するHono applicationを生成する。compilerはIR v2だけを受理し、targetとして`cloudflare-workers`を明示する。旧IR v1とそのupgraderは提供しない。

既存のWebSocket bridgeは独立した実行経路であり、`compile` subcommandを実行しない限り生成処理は行わない。

## アーキテクチャ

```text
TurboWarp project.json ─ manifest-aware frontend ─┐
                                                  ├─ Deploy IR v2
Deploy IR v2 JSON ─────── strict parser ──────────┘
  -> server-safe validator
  -> capability extraction
  -> platform-neutral Hono core
  -> Cloudflare adapter
  -> deterministic filesystem artifacts
```

IRの型とserializationは[Deploy IR v2 基礎仕様](deploy-ir-v2.ja.md)、許可blockは[Server-executable subset](server-executable-subset.ja.md)、target境界は[Compiler／Platform pipeline](compiler-platform-pipeline.ja.md)を正本とする。

## ブラウザーから使う

editorなどは、`@kubohiroya/turbowarp-http-server/compiler`を読み込むと、開いている作品をその場で変換できる。CLIも同じ関数を使うため、結果は一致する。

```ts
import {compileProject, formatDiagnostic, readSb3Project} from '@kubohiroya/turbowarp-http-server/compiler';

const project = JSON.parse(await readSb3Project(sb3Bytes)); // 開いている作品なら、そのproject.json
const result = await compileProject(project, {target: 'cloudflare-workers', name: 'my-app'});
if (result.ok) {
  result.files; // {'src/index.ts': '…', …}
} else {
  result.diagnostics.map(formatDiagnostic); // blockに関わるものは、sourceRefがspriteとblockを示す
}
```

- fileの読み書き、networkへの接続、公開は行わない。変換できないblockは例外ではなく`diagnostics`で返す。JSONとして読めない入力や壊れた`.sb3`は例外になる。
- Web Cryptoを使うため、HTTPSまたは`localhost`のpageで動かす。`.sb3`の読み取りには`DecompressionStream`も使う。
- 生成したfileの保存と公開は、呼び出し側が行う。

## CLI

```sh
# TurboWarpで保存した作品（project.jsonも可）
turbowarp-http-server compile \
  --input ./my-app.sb3 \
  --output ./generated-worker \
  --name my-app \
  --format turbowarp-json \
  --target cloudflare-workers

# Deploy IR v2 JSON
turbowarp-http-server compile \
  --input ./examples/compiler/message-app.v2.ir.json \
  --output ./generated-worker \
  --format ir \
  --target cloudflare-workers
```

`--name`はWorker名になり、D1は`<name>-db`、R2は`<name>-objects`になる。`project.json`は作品名を持たないため、省略時は`turbowarp-worker`とし、CLIが上書きの注意を表示する。同じ名前での再公開は同じWorkerの更新になる。IR入力でも指定でき、IRの`name`より優先する。Wranglerが受け付けない名前は`TW2_TARGET_NAME_INVALID`で停止し、自動では書き換えない。

`--target`は必須であり、compilerはplatformを推測しない。`.sb3`からは`project.json`だけを読む。外部extensionの版は作品に保存された拡張から見分け、見分けられないときだけ[manifest lock](compiler-manifest-registry.ja.md)を`--manifest-lock`で渡す。出力先が空でない場合は失敗し、置換する場合だけ`--force`を明示する。

## 生成物

IRのcapabilityに応じて次のfileを生成する。

```text
generated-worker/
  src/core.generated.ts
  src/index.ts
  src/platform.ts
  migrations/0001_init.sql   # record-storeまたはkey-value-store利用時
  package.json
  tsconfig.json
  wrangler.jsonc
  README.md
  turbowarp-server.generated.json
```

`core.generated.ts`はCloudflare SDKをimportしない。`index.ts`と`platform.ts`がD1／R2 bindingをHono coreのservice interfaceへ接続する。出力manifestにはadapter ID/version、capability plan、binding、生成file一覧を記録する。

## HTTP、state、storage

- request method、path、query、header、bodyは型付きIR expressionへ変換する。
- status/header操作の後、すべてのcontrol-flow pathをちょうど一つのterminal responseで終了する。
- handler variableはrequest-localであり、request終了時に破棄する。
- Scratch variable/list、broadcast、`forever`、暗黙の並行scriptは拒否する。
- `record-store`と`key-value-store`はCloudflare adapterでD1へ写像する。
- `object-storage`とstreaming binary bodyはR2へ写像する。
- 正確なcounterやroom state向けDurable ObjectsはMVP対象外である。

Asset Manager／Asset Cacheのbrowser blockをR2操作へ読み替えない。Asset Cacheはbrowser内の登録・cache・再生を担当し、server compilerではbrowser-only opcodeとして拒否する。portableなnamespace/key操作は`turbowarp-kvs` manifest、binary bodyは独立したIR v2 resource contractを正本とする。

## 認証と安全性

IR v2の認証はplatform-neutralなJWT capabilityとして表現する。Cloudflare adapterが未対応の認証capabilityを宣言した場合は、類似実装へfallbackせずcompile errorにする。OAuth/OIDC provider、login/callback、token発行は生成しない。

生成コードでは次を禁止する。

- Node.js専用の`fs`、`net`、`http`、`process`をWorker処理へ持ち込むこと
- module/global変数を永続stateとして使うこと
- unsafe header、CR/LF injection、runtime所有headerの上書き
- secret、credential、project IDをIR、target config、生成sourceへ直書きすること
- request body、binary payload、logical locator、platform SDK errorをdiagnosticへ出すこと

secretはWrangler secretまたはCloudflare dashboardから設定する。compilerとadapterはnetwork deploy、credential操作、cloud resource作成を行わない。

## 公開

公開は`compile`とは別の`deploy` commandが行う。生成先に入れたWranglerを呼び出し、次の順に進める。

1. 生成物とlogin状態を確かめ、同じ名前のWorkerとD1があるかを調べる。
2. accountと、作成・置換の内容を表示し、確認を取る。`--dry-run`はここで終わる。
3. D1がなければ作り、migrationを適用する。Workerより先に行い、表のない状態で公開される時間を作らない。
4. `wrangler deploy`を実行する。R2 bucketがなければWranglerが作る。
5. 作品が受け持たないpathへrequestを送り、生成したapplicationの404が返ることを確かめる。

- `wrangler.jsonc`にはresourceの名前だけを書き、IDは書かない。Wranglerが名前から見つける。
- 同じ名前のWorkerがあれば、`--update`がない限り止める。同じ作品かどうかは確実には判定できないためである。
- 調べる段階のcommandが失敗したときは、「存在しない」とみなさずに止める。
- 各手順は再実行できる。失敗しても、作ったものを自動では消さない。
- credentialはWranglerだけが扱う。`--secrets-file`はpathを渡すだけで、中身を読まない。

## ロールバック

問題時は生成物のdeployを停止し、既存のWebSocket bridgeを使用する。既存cloud resourceは自動削除しない。必要なD1/R2 dataをexportし、依存deploymentとbindingを確認した後、generated READMEに従って利用者が明示的にcleanupする。
