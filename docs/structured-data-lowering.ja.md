# Structured Data lowering

Deploy IR v2 frontendは、lockされた`@kubohiroya/turbowarp-structured-data` 0.11.0-rc.1〜0.19.1（manifest format 2）の名前付きの値を、リクエスト内のIR stateと既存のjson nodeへ変換します。ここでは[Structured Data named values（設計）](structured-data-named-values.ja.md)をもとに実装した規則を説明します。Cloudflare Workers、Firebase等のSDKはこの層から参照しません。

## 対応する版

loweringは`STRUCTURED_DATA_PACKAGE_VERSIONS`（`src/compiler/structured-data/lowering.ts`）に列挙した、検証済みの正確な版だけを受け付けます。0.11.0-rc.1から0.19.1までの公開版のうち、0.11.0-rc.2〜rc.4と0.12.3を除く版です。

- manifestのregistry登録では、server対応blockすべて（0.13系までは28個、0.14.0以降は33個）のsignatureが`KNOWN_SERVER_OPERATIONS`と完全に一致する必要があります。
- 0.4.0のmanifest（JSON文字列を受け取り返すAPI）は同じoperation IDで引数が違うため、registryで`TW2_MANIFEST_OPERATION_MISMATCH`になります。0.4.0の意味論へのfallbackはしません。
- signatureが一致しても、一覧にない版をlockしたprojectは、Structured Dataのblockごとに`TW2_UNSUPPORTED_OPERATION`で止まります。

## Operation mapping

| manifest operation | block | IR v2 |
| --- | --- | --- |
| `structuredData.parseJson` | `parseJson` | `named-value-set`（`structured-decode`、`schema: 'drop'`） |
| `structuredData.get` | `getJsonAtPath` | `json-stringify(json-get(named-value, PATH))` |
| `structuredData.getText` | `getTextAtPath` | `json-scalar-text(json-get(named-value, PATH))` |
| `structuredData.has` | `hasPath` | `json-has(named-value, PATH)` |
| `structuredData.keys` | `keysAtPath` | `json-stringify(json-keys(named-value, PATH))` |
| `structuredData.length` | `lengthAtPath` | `json-length(named-value, PATH)` |
| `structuredData.set` | `setJsonAtPath` | `named-value-set(json-set(named-value, PATH, VALUE), schema: 'keep')` |
| `structuredData.delete` | `deleteAtPath` | `named-value-set(json-delete(named-value, PATH), schema: 'keep')` |
| `structuredData.typeAtPath` | `typeAtPath` | `json-type(named-value, PATH)` |
| `structuredData.appendJson` | `appendJson` | `named-value-set(json-insert(VALUE, named-value, PATH), schema: 'keep')` |
| `structuredData.insertJson` | `insertJson` | `named-value-set(json-insert(VALUE, named-value, PATH, INDEX), schema: 'keep')` |
| `structuredData.swapItems` | `swapItems` | `named-value-set(json-swap(named-value, PATH, A, B), schema: 'keep')` |
| `structuredData.copyAtPath` | `copyAtPath` | `named-value-set(json-copy(json-get(named-value FROM, SOURCE), named-value, PATH), schema: 'keep')` |
| `structuredData.parseYaml` | `parseYaml` | `named-value-set`（`structured-decode`の`format: 'yaml'`、`schema: 'drop'`） |
| `structuredData.toYaml` | `toYaml` | `yaml-stringify(named-value)` |
| `structuredData.parseJsonWithSchema`／`parseYamlWithSchema` | 同名 | `named-value-set`（`structured-decode`、`schema: {id, version}`） |
| `structuredData.schemaOf` | `schemaOf` | `json-stringify(named-value-schema)` |
| `structuredData.hasSchema` | `hasSchema` | `schema-exists` |
| `structuredData.defineSchema` | `defineSchema` | `schema-define` |
| `structuredData.beginSchema`／`addSchemaProperty`／`commitSchema` | 同名 | `schema-begin`／`schema-property`／`schema-commit` |
| `structuredData.deleteSchema` | `deleteSchema` | `schema-delete` |
| `structuredData.deleteData` | `deleteStructuredData` | `named-value-delete` |
| `structuredData.hasData` | `hasStructuredData` | `named-value-exists` |
| `structuredData.toJson` | `toJson` | `json-stringify(named-value)` |
| `structuredData.forEach` | `forEachAtPath` | `json-for-each`（root=`named-value`） |
| `structuredData.currentKey` | `currentKey` | `iteration-key` |
| `structuredData.currentIndex` | `currentIndex` | `iteration-index` |
| `structuredData.currentValue` | `currentValueJson` | `json-stringify(iteration-value)` |
| `structuredData.currentGet` | `currentJsonAtPath` | `json-stringify(json-get(iteration-value, PATH))` |
| `structuredData.currentGetText` | `currentTextAtPath` | `json-scalar-text(json-get(iteration-value, PATH))` |

frontendは、Structured DataのCOMMAND blockを`StructuredDataLoweringContext.lowerStatement`へ、reporterを`lowerReporter`へ、LOOP blockを`lowerForEach`へ渡します。

manifestで`pure`とされるreporterも保管場所の現在の値を読みます。IRはこれらを並べ替えたり、結果を使い回したりしません。coreはIRを書かれた順に解釈します。

`copyDocumentTree`と`lastError`はmanifestで`server.supported: false`なので、subset validatorが`TW2_UNSUPPORTED_OPERATION`で拒否します。

## 失敗したとき

Structured Data 0.17.0から、失敗しうるblockには「失敗しても続行する」（既定）と「失敗したら止める」の設定があります。manifestには載らず、projectの`fields.ON_ERROR`に保存されます。frontendは0.17.0以降の版をlockしたときだけこれを読み、IRの`onFailure`へ移します。`stop`以外の値と、設定のないblockは、ブラウザと同じく`continue`です。

| 設定 | サーバーの動作 |
| --- | --- |
| `continue` | 失敗したblockだけを飛ばします。値は変わりません。reporterは空文字、真偽blockは`false`を返し、`for each`は本体を実行せずに次へ進みます。 |
| `stop` | HTTP status 422とerror codeを返して、handlerを終えます。 |

- reporterは`structured-attempt`で包みます。`named-value-set`、`named-value-delete`、`json-for-each`は、statement自身が`onFailure`を持ちます。
- `stop`のblockの失敗は、それを入力に使うblockが`continue`でも、handlerを終えます。Scratchは入力をすべて評価してからblockを実行するので、block自身が先に失敗したときも、まだ評価していない入力の`stop`を確かめます。
- `continue`で飛ばすのは、Structured Dataのerror codeだけです。KVSやcapabilityのerrorは、これまでどおりhandlerを終えます。
- literalから失敗すると分かるものは、設定にかかわらずcompile時に止めます。

0.16.2までの版には設定がなく、失敗すれば必ずhandlerを終えます。**lockを0.17.0以降に上げると、422を返していた失敗が、既定では飛ばされるようになります。**422を返したいblockには「失敗したら止める」を選んでください。

## 値の寿命と範囲

generated coreの`executeRoute`は、`handlerVariables`と並べてリクエスト内の保管場所`namedValues`（`Map`）を持ちます。リクエストの開始時は空で、終了時に破棄します。リクエストやworkerをまたいで共有しません。

- manifestの`lifetime: untilProjectStop`は、サーバーでは「リクエスト終了まで」と読み替えます。
- routeは1つのtargetのscriptから作られ、broadcastとcloneは拒否されるので、リクエストごとの保管場所がそのtargetの保管場所になります（`scope: target`）。
- リクエストをまたいで値を残すには、`to JSON [NAME]`の結果を`kvs.setText`に渡し、`kvs.getText`の結果を`parse JSON [TEXT] as [NAME]`に渡します。

`named-value-set`の`schema`は、`drop`（schemaを指定しない`parse`）がschema参照を外し、`{id, version}`が値を検証して参照を付け、`keep`（pathを指定する更新）が参照を残します。参照の付いた値の更新は、下の「Schema」のとおり検証します。

## Schema

登録したSchemaと、`begin schema`で組み立てている途中の定義も、名前付きの値と同じくリクエストごとに持ち、終了時に破棄します。**Schemaは、使うHTTPハンドラーの中で毎回定義してください。**緑の旗で定義したSchemaは、サーバーにはありません。

- 検証には、ブラウザ版と同じ`@kubohiroya/turbowarp-named-functions/composition`の`validateSchemaDefinition`と`validateAgainstSchema`を使います。対応するkeywordもその範囲です。
- `parse … with schema`は、Schemaの参照、登録の有無、NAME、TEXTの解析、値の検証の順に確かめます。schemaを指定しない`parse JSON`と違い、NAMEの確認がTEXTの解析より先です。
- 参照の付いた値を`set`、`delete`、`appendJson`、`insertJson`、`swapItems`、`copyAtPath`で更新するときは、更新後の値全体を検証してから置き換えます。合わなければ`SCHEMA_VALIDATION_FAILED`、Schemaが削除済みなら`SCHEMA_NOT_FOUND`で、値は変わりません。同じ番号同士の`swapItems`は更新ではないので、検証しません。
- Schemaを削除しても、同じidと版で定義し直しても、結び付いている値はそのままです。次の更新から新しい状態で検証します。
- 不正なSchema、id、版、`EXTRA`、`TYPE`、`REQUIRED`と、`begin schema`のない`add property`・`commit schema`は、すべて`INVALID_SCHEMA`です。`define schema`のTEXTには、`parse JSON`の大きさや深さの上限はありません。

## 名前

NAMEには任意の式を使えます。coreはScratchの`Cast.toString`（`String(value)`）で文字列にし、前後の空白を除きます。空なら`INVALID_NAME`、値がなければ`DATA_NOT_FOUND`です。`has data`も空の名前を`INVALID_NAME`にします。

空白だけ、または空のliteralはcompile時に`TW2_STRUCTURED_INVALID_NAME`（`sourceRef.input`は`NAME`）です。IR validatorは、名前の式がScratchのscalar（string、number、boolean、`json-text`）であることを確かめます。

## 評価の順序

coreは`named-value-set`で値を先に評価し、名前をその後に評価します。ブラウザの順序とは次のように対応します。

- `parse JSON`はTEXTを解析してからNAMEを確かめます。そのため`INVALID_JSON`と`PARSE_LIMIT_EXCEEDED`が`INVALID_NAME`より先です。
- `appendJson`と`insertJson`はVALUEの解析を、`copyAtPath`はコピー元の読み出しを、NAMEより先に行います。
- `set`はNAME、値の有無、VALUEの解析、pathの更新の順です。`set`と`delete`の値は`named-value`を含むので、値を先に評価しても`INVALID_NAME`と`DATA_NOT_FOUND`が先に出ます。

`set`と`delete`では、名前の式を`named-value`と`named-value-set`で2回評価します。IRの式は副作用を持たないので、どちらも同じ名前になります。例外はKVSの読み出しを名前に使い、2回の評価の間に別のリクエストがその値を書き換えた場合です。

## JSONの解析

`parse JSON`のTEXTは、`@kubohiroya/turbowarp-yaml-json`のcodecと同じ上限と順序で解析します（`structured-decode`、`decodeStructuredJson`）。

1. UTF-8のbyte数（`TextEncoder`の数え方で、lone surrogateはU+FFFDの3 byte）が262,144を超えれば`PARSE_LIMIT_EXCEEDED`
2. `JSON.parse`が失敗すれば`INVALID_JSON`
3. 深さ優先に値をたどり、深さ（rootが0、子は1深い）が64を超えるか、値の数（object keyは数えない）が50,000を超えれば`PARSE_LIMIT_EXCEEDED`。たどる途中で有限でない数（`1e999`等）に会えば`INVALID_JSON`

codecはjsonc-parserで構文を確かめてから`JSON.parse`で値を作るので、受け付ける構文は`JSON.parse`と同じです。重複keyは最後の値になり、`"__proto__"`は普通のkeyとして残ります。

literalのTEXTはcompile時に同じ規則で解析してtyped literalにします。不正または上限超過のliteralは`TW2_STRUCTURED_INVALID_LITERAL`で止まります。

`appendJson`と`insertJson`のVALUEも、`parse JSON`のTEXTと同じ規則で解析します。この2つと`swapItems`、`copyAtPath`は、更新した値全体にも深さと値の数の上限を適用します。

`set`のVALUEは、ブラウザが`JSON.parse`するだけなので上限を設けません。literalはcompile時に解析し、不正なら`TW2_STRUCTURED_INVALID_LITERAL`です。動的なVALUEは`json-text-coerce`と`json-parse`で解析します。動的なVALUEはstringまたは`json-text`の式に限り、それ以外は`TW2_STRUCTURED_TYPE_MISMATCH`です。

## YAMLの解析と出力

`@kubohiroya/turbowarp-yaml-json`のcodec（`parseValue`、`serializeValue`）をそのまま使います。上限はJSONと同じです。YAML 1.2のcore schemaで読み、alias、stringでないkey、重複key、未知のtag、`.inf`・`.nan`、複数documentは`INVALID_YAML`です。`to YAML`はkeyをUnicode code point順に並べ、末尾に改行を付けません。

数千段の入れ子は、YAML parserが先に読むのをやめるので、ブラウザと同じく`PARSE_LIMIT_EXCEEDED`ではなく`INVALID_YAML`になります。

literalのTEXTは、JSONと同じくcompile時に解析してtyped literalにします。

## 生成物の依存

生成するcoreは、必要なprojectに限って次のpackageを読み込み、adapterが生成する`package.json`の`dependencies`に加えます。どちらも使わないprojectの依存は変わりません。

| package | 加える条件 |
| --- | --- |
| `@kubohiroya/turbowarp-yaml-json` | リクエスト時にYAMLを解析する、または`to YAML`を使う |
| `@kubohiroya/turbowarp-named-functions` | `define schema`または`commit schema`を使う |

`@kubohiroya/turbowarp-named-functions`は`engines`にNode 24以上を宣言しています。生成するFirebase FunctionsはNode 22なので、`npm install`が`EBADENGINE`の警告を出しますが、使う2つの関数はNode 22で動きます。`engine-strict`を有効にしている環境ではinstallが止まります。

## 出力

JSONを返すreporterは`json-stringify`で、object keyをUnicode code point順に並べたcompactなJSONを返します。codecの`serializeValue`（`keyOrder: 'unicode'`、`indent: 0`）と同じ文字列です。

textを返すreporterは`json-scalar-text`です。stringはそのまま、numberとbooleanはJSON表記を返し、null、array、objectは`TYPE_MISMATCH`です。

`json-text`はruntimeではstringです。IR validatorは、Scratchが値をstringにする位置（handler variableの名前と値、KVSのnamespace・key・値、response header、Structured Dataの名前とTEXT）で`json-text`を受け付けます。parse済みのJSON値が要る位置では受け付けません。`concat`は今もstring同士だけです。

## Path

grammar IDは`tw-structured-path@1`です。compiler自身が次のliteral grammarだけを解析し、manifestからparser codeを読み込みません。

- root `$`
- identifier key `.name`
- array index `[0]`
- JSON quoted key `["name.with.dots"]`

`["0"]`はkey、`[0]`はindexとして異なるtyped segmentになります。dynamic pathは`TW2_STRUCTURED_DYNAMIC_PATH`、不正literalは`TW2_STRUCTURED_INVALID_PATH`です。diagnosticの`sourceRef.input`には`PATH`等の入力名を保持します。

`has`がfalseを返すのは`PATH_NOT_FOUND`と`INDEX_OUT_OF_RANGE`のときだけです。`keys`はobjectだけ、`length`はarrayだけを受け付けます。`set`はroot置換、既存objectへのkey追加、既存array indexの置換だけを行い、中間containerの生成とappendはしません。`delete`はarray要素を左へ詰め、rootの削除はcompile時に`TW2_STRUCTURED_INVALID_PATH`で拒否します。`insertJson`のINDEXと`swapItems`のA・Bは0から数える整数で、数を表す文字も受け付けます。負の数、小数、空欄、範囲外は`INDEX_OUT_OF_RANGE`です。同じ番号同士の`swapItems`は何も変えません。すべての更新は新しい値を作り、それを名前に結び付け直します。

## Iteration

`forEach`の`MAX`は1以上のinteger literalだけを受理します（`TW2_STRUCTURED_INVALID_MAX`）。固定の上限はなく、マニフェストが宣言する`maximum`（Structured Data 0.17系までは1000）も適用しません。その版のブラウザ版は、1000を超える`MAX`を実行時に拒否します。IR validatorでは通常loopと共通のnesting上限8とroute worst-case work上限10000も適用します。

`json-for-each`はroot（`named-value`）を1回だけ評価するので、ループ開始時の値を反復します。ブラウザもループ開始時に要素を写し取るので、本体での`set`、`delete`、`delete data`は反復に影響しません。

各loopはsource blockから決定的な`loopId`を作ります。current reporterは構文木上で最も内側のloopへ束縛され、nested loop終了後は外側へ戻ります。loop外の参照は`TW2_ITERATION_CONTEXT_REQUIRED`です。`current JSON at path`と`current text at path`は、ブラウザと同じくloopの有無をpathより先に確かめるので、loop外では不正なpathでもこのdiagnosticだけを返します。objectはUnicode code point順、arrayはindex順で反復します。

## 実行時error

runtime helperとgenerated coreは、次のcodeをHTTP status 422の`IrRuntimeError`として返します。responseは`{"error":{"code":"..."}}`だけで、名前、path、入力値を含めません。

- `INVALID_JSON`
- `INVALID_YAML`
- `INVALID_NAME`
- `DATA_NOT_FOUND`
- `INVALID_PATH`（malformed IR防御。正常なgenerated codeでは発生しない）
- `PATH_NOT_FOUND`
- `TYPE_MISMATCH`
- `INDEX_OUT_OF_RANGE`
- `ITERATION_LIMIT_EXCEEDED`
- `ITERATION_CONTEXT_REQUIRED`（adapter側防御用）
- `PARSE_LIMIT_EXCEEDED`
- `INVALID_SCHEMA`
- `SCHEMA_NOT_FOUND`
- `SCHEMA_VALIDATION_FAILED`

## compile時に止まるもの

ブラウザでは実行時のerrorになるもののうち、literalから結果が分かるものはcompile時に止めます。

| ブラウザのruntime code | サーバーのdiagnostic | 理由 |
| --- | --- | --- |
| `INVALID_PATH` | `TW2_STRUCTURED_INVALID_PATH` | PATHはliteralに限る |
| rootの`delete`による`INVALID_PATH` | `TW2_STRUCTURED_INVALID_PATH` | rootのpathはliteralで分かる |
| `ITERATION_CONTEXT_REQUIRED` | `TW2_ITERATION_CONTEXT_REQUIRED` | loopはIRで字句的に決まる |
| literalのNAMEによる`INVALID_NAME` | `TW2_STRUCTURED_INVALID_NAME` | 空のliteralは分かる |
| literalのTEXTによる`INVALID_JSON`、`INVALID_YAML`、`PARSE_LIMIT_EXCEEDED` | `TW2_STRUCTURED_INVALID_LITERAL` | literalのTEXTはcompile時に解析する |
| literalのVALUEによる`INVALID_JSON` | `TW2_STRUCTURED_INVALID_LITERAL` | literalのVALUEはcompile時に解析する |
| literalのINDEX、A、Bが0以上の整数でないことによる`INDEX_OUT_OF_RANGE` | `TW2_STRUCTURED_INVALID_INDEX` | どの配列にもない番号だと分かる |
| literalのSchema、id、版、`EXTRA`、`PROPERTY`、`TYPE`、`REQUIRED`による`INVALID_SCHEMA` | `TW2_STRUCTURED_INVALID_SCHEMA` | 登録できないと分かる |

動的なNAME、TEXT、VALUE、番号は、ブラウザと同じruntime codeを返します。

## ブラウザとの既知の差

- 数千段の入れ子（Node 24の既定のstackでは8,000段）では、ブラウザのjsonc-parserが再帰の深さで`RangeError`を投げ、Structured Dataのerrorになりません。サーバーは上限どおり`PARSE_LIMIT_EXCEEDED`を返します。
- request bodyの先頭のBOMは、bodyをtextにする時点で取り除かれます。これは`current request body`の性質で、Structured Dataの解析自体はBOMを`INVALID_JSON`にします。
- 0.16.2までの版で、1つのblockの入力とblock自身の両方が失敗するとき、返すerror codeがブラウザの最初のerrorと違うことがあります。どちらもstatusは422です。
- 0.18.0までのブラウザ版は、Schemaの`x-function`の形を確かめません。サーバーは、版にかかわらず不正な`x-function`を`INVALID_SCHEMA`にします。
- 0.19.0からのブラウザ版は、名前`@event`をNamed Valuesのイベント用に予約し、その名前への書き込みを`INVALID_NAME`にします。サーバーにはイベントがなく、`@event`をほかの名前と同じに扱います。
- `length`が失敗して返す空文字を`respond with JSON`へ直接渡すと、ブラウザは空のbodyを、サーバーは`""`を返します。

## 検証

- `tests/fixtures/structured-data/semantic-parity.json`は、turbowarp-structured-dataのcommit `6bbb908`（manifestFormatVersion 2）からbyte単位で取り込んだfixtureです。取り込み元とSHA-256は`semantic-parity.source.json`に記録しています。`tests/structured-data-parity.test.ts`は、`cases`と`readCases`をそれぞれ最小のTurboWarp projectにし、frontend、IR validator、generated coreを通して実行します。literalの入力と、request由来の入力の両方で実行します。
- `tests/structured-data-differential.test.ts`は、公開されたブラウザ版（devDependencyの`@kubohiroya/turbowarp-structured-data/bundle-module`）とサーバーに同じblock列を実行させ、結果または最初のerror codeが一致することを確かめます。error順、上限の境界、JSON構文の端、反復時の写し取りを含みます。
- `tests/structured-data-failure-mode.test.ts`は、0.19.1のblock列を、公開版のblockが呼ぶ入口とサーバーの両方で実行し、結果が一致することを確かめます。配列を編集するblock、`continue`と`stop`、入れ子の入力、loopを含みます。取り込んだ`collection-parity.json`も実行します。
- `tests/structured-data-yaml-schema.test.ts`は、YAMLとSchemaのblock列を0.19.1のブラウザ版とサーバーの両方で実行し、結果が一致することを確かめます。turbowarp-structured-dataのv0.18.1から取り込んだ`schema-parity.json`も、JSONとYAMLの両方で実行します。対応する0.11.0-rc.1〜0.18.0の19版とも、上の既知の差を除いて一致することを確かめました（対応時に1回。CIでは実行しません）。
- `scripts/check-target-runtimes.mts`は、両方のpackageを使うrouteを、WranglerとFirebase Emulatorの上で実行します。
- 0.13.1〜0.17.1は、JSONの同じtestを各版の公開packageに差し替えて実行し、上の既知の差を除いて一致することを確かめました（0.18.0対応時に1回。CIでは実行しません）。
- 0.18.0と0.18.1の違いは、Schemaの`x-function`の形を登録時に確かめることだけです。0.18.2と0.18.3の拡張のスクリプトは0.18.1と同じです。0.19.0と0.19.1のmanifestは0.18.3と同じで、変換に関わる違いは`@event`（上の既知の差）だけです。
- `tests/compiler-manifest-artifacts.test.ts`は、installしたpackageのmanifestをregistryへ登録し、33個のserver operationがallowlistと一致することを確かめます。

## ロールバック

問題時は、Structured Dataのmanifest lockを使う生成を停止し、ブラウザまたはWebSocket bridgeで実行します。manifest versionが一致しないときはcompileを停止し、旧意味論へfallbackしません。
