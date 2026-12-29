# Deploy IR v2 基礎仕様

Deploy IR v2は、TurboWarpのHTTP handlerをplatform-neutralな型付き表現へ変換する中間表現です。compilerが受理するIR versionはv2だけです。

型、strict parser、JSON Schema、canonical serializerに加え、明示的なtargetを選択するCLI pipelineを提供します。[Compiler／platform adapter境界](compiler-platform-pipeline.ja.md)を参照してください。

外部extension manifestのlock／offline解決仕様は[Compiler extension manifest registry](compiler-manifest-registry.ja.md)を参照してください。

許可block、binding scope、bounded control flow、response、work budgetの規則は[Server-executable subset](server-executable-subset.ja.md)を参照してください。

Structured Data blockの変換規則は[Structured Data lowering](structured-data-lowering.ja.md)を参照してください。

binary resourceの所有権、上限、storage contractは[Binary resource semantics](binary-resource-semantics.ja.md)を参照してください。

Cloudflare／Firebaseのstorage mappingとtarget設定は[IR v2 platform storage adapter](platform-storage-adapters.ja.md)を参照してください。

layer横断のgolden／trace検証は[IR v2 semantic conformance harness](ir-v2-conformance.ja.md)を参照してください。

Structured／document／binaryを共通HTTP bodyとして返すprovider contractと`respond-named-body` statementは[Named response body provider contract](named-response-body.ja.md)を参照してください。実provider adapterは後続実装です。

## Versionと有効化

- rootの`version`は整数`2`です。
- manifest schema version、extension package version、adapter versionとは独立しています。
- CLIでは`--target`を必須とし、targetを暗黙選択しません。
- rootのversionが2以外なら`TW2_IR_VERSION`で拒否します。

## 型

IR JSONへ格納できるatomic value typeは次のとおりです。

- `null`
- `boolean`
- `number`
- `string`
- `json-text`
- `json-array`
- `json-object`
- `binary-ref`

`number`は有限IEEE-754 binary64とし、`NaN`と±`Infinity`を拒否します。`-0`は`0`へ正規化します。`json-text`は有効なapplication JSONを表すnominal string境界で、通常の`string`やparse済みJSON値とは暗黙に混同しません。ただしruntimeではstringなので、validatorはScratchが値をstringにする位置（handler variable、KVS、response header、Structured Dataの名前とTEXT）では`json-text`もScratch scalarとして受け付けます。`json-array`と`json-object`は再帰的なJSON値で、resourceを内包できません。

`binary-ref`はbyte列ではなく、`namespace`と`key`、任意の`contentType`、`size`、`sha256:<hex>`形式の`integrity`、opaque `revision`を持つ論理descriptorです。`base64`、`bytes`、data URL等のinline payload fieldは許可しません。

`binary-body`はvalueではありません。stream本体をIR JSONへ格納せず、`resource` bindingのIDとしてだけ表現します。この区別により、後続validatorがclone、二重consume、scope外利用を検出できます。

union typeは次の形式です。

```json
{"kind":"union","members":["null","json-object"]}
```

## Expressionとstatement

すべてのexpressionは`valueType`を持ちます。v2で定義済みのexpressionはliteral、request、request-value、concat、scratch-operator、html-build、handler-variable、handler-variable-exists、handler-variable-names、bindingに加え、KVS get／has／list、明示的なJSON parse／serialize、path操作、iteration reporter、Structured Dataの名前付きの値の読み出し・解析・text化です。

statementはHTTP response操作、handler-variable操作、Structured Dataの名前付きの値の書き込み・削除、KVS set／delete、論理record／object storage操作、binary body producer／consumer、typed `if`、bounded-loop、`json-for-each`、terminal responseを表現します。一般的なScratch control blockを受理するかどうかはschemaではなくfrontend／validatorの責務です。

`concat`と`scratch-operator`の入力は、string、json-text、number、booleanに限ります。list、object、binaryは暗黙に文字列にせず、`TW2_BINDING_TYPE_MISMATCH`で止めます。`scratch-operator`の演算の一覧と、入力の数、結果の型は`src/compiler/ir-v2/operators.ts`が定めます。`html-build`のhandle（`html:1`）は1 requestの中だけで有効です。

`src/scratch-operators.ts`と`src/html-builder.ts`は、使うときだけ生成物に含めます。変更したら`pnpm run runtime-sources`で埋め込みを更新します。

### Structured Dataの名前付きの値

名前付きの値はリクエスト内の保管場所に置き、リクエストの開始時は空で、終了時に破棄します。既存のjson nodeは任意のJSON式をrootに取るimmutableな式なので、その前後に次の読み出しと書き込みを置きます。規則の詳細は[Structured Data lowering](structured-data-lowering.ja.md)を参照してください。

| 種類 | node | 型・意味 |
| --- | --- | --- |
| 式 | `named-value {name}` | JSON値。名前は`Cast.toString`して前後の空白を除き、空なら`INVALID_NAME`、なければ`DATA_NOT_FOUND` |
| 式 | `named-value-exists {name}` | boolean。空の名前は`INVALID_NAME` |
| 式 | `structured-decode {format: 'json' \| 'yaml', text}` | JSON値。UTF-8で262,144 byte、深さ64、値50,000個のcodecと同じ上限（`PARSE_LIMIT_EXCEEDED`）と、`INVALID_JSON`または`INVALID_YAML` |
| 式 | `json-scalar-text {value}` | string。stringはそのまま、numberとbooleanはJSON表記、null・array・objectは`TYPE_MISMATCH` |
| 式 | `yaml-stringify {value}` | string。keyをcode point順に並べたYAML |
| 式 | `named-value-schema {name}` | object。結び付いたSchemaの`{id, version}`。なければ空のobject |
| 式 | `schema-exists {id, version}` | boolean。不正なidと版は`INVALID_SCHEMA` |
| 式 | `json-type {root, path}` | string。`null`、`array`、`object`、`string`、`number`、`boolean` |
| 式 | `json-insert {value, root, path, index?}` | arrayに1項目を加えたJSON値。`index`がなければ末尾 |
| 式 | `json-swap {root, path, a, b}` | arrayの2項目を入れ替えたJSON値 |
| 式 | `json-copy {value, root, path}` | `value`を`path`に置いたJSON値。`json-set`と違い、`value`を`root`より先に評価する |
| 式 | `structured-attempt {value, onFailure}` | 1つのreporter。`onFailure`が`continue`なら、失敗したときにbooleanは`false`、ほかは空文字になる。`length`の型は、numberとstringのunion |
| 文 | `named-value-set {name, value, schema: 'drop' \| 'keep' \| {id, version}}` | 値を名前に結び付ける。`drop`はschema参照を外し、`keep`は参照があれば検証して残す。どちらも値を先に、名前を後に評価する。`{id, version}`はSchema、名前、値の順に評価し、検証して参照を付ける |
| 文 | `named-value-delete {name}` | 名前を外す。なければ`DATA_NOT_FOUND` |
| 文 | `schema-define {id, version, text}` | JSON textのSchemaを登録する |
| 文 | `schema-begin {id, version, extra}` | Schemaの組み立てを始める。`extra`は`allow`か`reject` |
| 文 | `schema-property {property, type, required}` | 組み立て中のSchemaにpropertyを加える。`required`は`required`か`optional` |
| 文 | `schema-commit` | 組み立てたSchemaを登録する |
| 文 | `schema-delete {id, version}` | Schemaを削除する。なければ`SCHEMA_NOT_FOUND` |

`json-insert`、`json-swap`、`json-copy`は、更新した値全体に、深さ64と値50,000個の上限を適用します。`named-value-set`、`named-value-delete`、`schema-*`の文、`json-for-each`は、任意の`onFailure`（`continue`または`stop`）を持てます。ないときは、失敗すればhandlerを終えます。意味は[失敗したとき](structured-data-lowering.ja.md#失敗したとき)を参照してください。

名前とTEXT、Schemaの各入力はScratch scalar（string、number、boolean、`json-text`）、`named-value-set`の値と`json-scalar-text`・`yaml-stringify`の入力はtyped JSON値でなければなりません。work budgetは各nodeを1 stepとし、入力の分を加えます。`named-value-set`、`named-value-delete`、`schema-*`のeffectは、handler variableと同じ`handler-state-write`です。

statementのeffectは入力側が自由に申告するfieldにはせず、statement kindから`IR_V2_STATEMENT_EFFECTS`で決定的に導出します。分類は`response-write`、`handler-state-write`、`key-value-read`、`key-value-write`、`record-read`、`record-write`、`control`等です。これにより入力がeffectを過少申告してvalidatorを迂回することを防ぎます。

JSON pathは`PathSegmentV2`とschemaの`pathSegment`で、string keyと非負整数indexを別のvariantとして定義します。`json-for-each`はlexical `loopId`を作り、そのbody内だけでiteration key／index／value reporterから参照できます。

`sourceRef`はtarget index/name、block ID、opcode、任意のinput名を保持します。diagnostic用であり、生成コードの意味には影響しません。direct IRでは省略できます。

## Strict parsing

`parseDeployIrV2Json`はJSON textを読み、次を拒否します。

- duplicate object key
- unknown field
- unknown node kind
- 型とliteral値の不一致
- 非有限number
- 不正なbinding ID
- 不正なsourceRef

失敗時は`DeployIrV2ParseError`を送出し、呼び出し側が文面を解析せず扱える安定したcodeを持たせます。

- `TW2_IR_JSON_SYNTAX`: JSON構文エラー
- `TW2_IR_DUPLICATE_KEY`: duplicate object key
- `TW2_IR_VERSION`: 未対応IR version
- `TW2_IR_UNKNOWN_FIELD`: unknown field
- `TW2_IR_UNKNOWN_NODE`: unknown expression／statement等のnode kind
- `TW2_IR_INVALID_VALUE`: その他のschema／値制約違反

既知objectには`additionalProperties: false`を適用します。未知fieldを無視して将来の意味へ誤変換しません。

machine-readable schemaは[`schemas/deploy-ir-v2.schema.json`](../schemas/deploy-ir-v2.schema.json)です。runtime parserはschema validatorの有無に依存せず、同じnode集合を検証します。

## Canonical serialization

IR documentのhashとgolden比較にはRFC 8785（JCS）形式を使用します。object keyはUTF-16 code unit順、array順は保持、whitespaceは挿入しません。lone surrogateを含む不正なUnicode stringはcanonicalizeせず拒否します。

これはStructured Data extensionが扱うapplication JSONの正規化規則とは別です。application JSONをIR document用JCSへ暗黙変換しません。

## Capability

IR coreは製品名ではなく、次のような論理requirementを持ちます。

- `record-store`
- `key-value-store`
- `object-storage`
- `streaming-body`
- `named-body-provider`
- `request-metadata: client-address`
- `auth: external-jwt | trusted-access-jwt`

D1、Cloudflare KV、R2、Firestore、Cloud Storage等の選択はIRへ書かず、後続のPlatformAdapterが行います。現行`key-value-store`はread-after-writeを要求するため、Cloudflare adapterはD1へ写像します。

capabilityとunion typeのmemberはsetとして扱い、parserが重複を拒否して決定的な順序へ正規化します。routeとstatementの配列順は実行順なので保持します。

## ファイル

- `src/compiler/ir-v2/types.ts`: TypeScript型
- `src/compiler/ir-v2/parse.ts`: strict object parser
- `src/compiler/ir-v2/strict-json.ts`: duplicate-keyを拒否するJSON text parser
- `src/compiler/ir-v2/canonical.ts`: canonical serializer
- `schemas/deploy-ir-v2.schema.json`: JSON Schema
- `examples/compiler/message-app.v2.ir.json`: v2 example

## ロールバック

問題時は生成・deployを停止し、既存のbrowser bridgeを利用します。compilerはcloud resourceを変更しないため、自動削除は行いません。
