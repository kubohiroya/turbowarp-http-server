# Server-executable subset

Deploy IR v2 pipelineは、TurboWarp projectをそのままserver runtimeとして実行しません。frontendでHTTP handlerから到達するblockをallowlist検証し、lowering後のIRをtarget-neutral validatorで再検証します。validatorを迂回してv2 code generationするoptionは提供しません。

このvalidatorはすべてのDeploy IR v2生成で必ず実行し、検証を迂回するCLI経路を提供しません。

## TurboWarp block subset

MVPで許可するblockは次の範囲です。

- HTTP request hat（全requestを受ける`when HTTP request received`と、methodとpathを指定する`when HTTP [METHOD] [PATH] is requested`）、request field／query／header reporter
- response status／header／terminal response
- request-local handler variable
- HTTP methodとpathのguardとしてのtop-level `control_if`。pathまたはmethodを読む条件を持つ、`when HTTP request received`直下の`control_if`をguardとみなす。`<current HTTP method = GET>`、または`<<current HTTP method = GET> and <current request path = /works>>`の形に限る。pathは小文字のliteralで、指定したときはsprite名の代わりにrouteのpathになる
- 条件分岐の`control_if`と`control_if_else`、応答した後の`control_stop`（`this script`だけ）。下の「条件分岐と応答」に従う
- Scratchの演算block（`operator_*`）、`sensing_dayssince2000`、`sensing_current`。型の変換はScratchのCastと同じで、`tests/scratch-operators.test.ts`がScratch VMと照合する
- HTMLを組み立てるblock（`newHtmlElement`〜`renderHtmlDocument`）。`src/html-builder.ts`をextensionと生成物で共有するため、escapeと、危険な属性・URLの除外も同じになる
- `currentRequestId`。serverではrequestごとのUUIDを返す
- literal `0..1000`の`control_repeat`
- lock済みmanifestで`server.supported: true`かつcompiler allowlistとsignatureが一致するoperation

明示的に拒否するものは次のとおりです。

| 分類 | 代表opcode | diagnostic | 理由 |
| --- | --- | --- | --- |
| global variable/list | `data_*` | `TW2_GLOBAL_STATE_UNSUPPORTED` | request／workerを越える共有stateになる |
| broadcast/message | `event_broadcast*` | `TW2_MESSAGE_UNSUPPORTED` | schedulerとlifetimeをbounded requestへ写像できない |
| unbounded loop | `control_forever` | `TW2_UNBOUNDED_LOOP` | 上限を静的証明できない |
| clone | `control_*clone*` | `TW2_CLONE_UNSUPPORTED` | sprite runtime stateへ依存する |
| renderer/audio/UI | `motion_*`、`looks_*`、`sound_*`等 | `TW2_RUNTIME_DEPENDENCY_UNSUPPORTED` | browser／sprite runtimeへ依存する |
| routeを選べないguard | hat直下の`control_if` | `TW2_CONTROL_FLOW_UNSUPPORTED` | methodやpathを上の形で比べていないと、routeを決められない |
| manifest未許可 | 任意extension block | `TW2_UNSUPPORTED_OPERATION` | block manifestの存在だけではserver実行を許可しない |

project内に存在してもHTTP request hatから到達しないbrowser scriptはserver compilerの対象にせず、このvalidatorでは拒否しません。

## 条件分岐と応答

browserでは応答blockの後もscriptが続き、serverでは応答で終わります。動作が食い違う形は、変換時に止めます。

- どのbranchを通っても、必ず応答する。応答しない経路があれば`TW2_MISSING_RESPONSE`
- 応答した後に別のblockを実行しない。あれば`TW2_RESPONSE_NOT_LAST`。残りを`else`に入れるか、応答の直後に`stop this script`を置く
- 条件が空なら偽。booleanでない値はScratchのCastでbooleanにする
- loopの中では応答できない

`sensing_current`は、serverの時刻帯の値を返します。Cloudflare WorkersではUTCなので、`TW2_SERVER_TIME_ZONE`の警告を出します。生成は止めません。

## Hatとroute

| hat | IRのmethodとpath |
| --- | --- |
| `whenHttpRouteRequested` | hatに書いたmethod（`any method`は`ALL`）とpath。`:name`はpath parameter |
| `whenHttpRequestReceived` | top-level guardのmethodとpath。pathの指定がなければStageは`/`、spriteは名前から作る`/<name>`。methodの指定がなければ`ALL` |

- `whenHttpRouteRequested`のrouteを具体的なpathから順に並べ、その後に`whenHttpRequestReceived`のrouteを置きます。browser bridgeの選び方と同じ順です。規則は`src/http-routes.ts`をextensionとcompilerで共有します。
- pathがliteralでない、または使えない文字を含む場合は`TW2_ROUTE_INVALID`です。
- 同じrequestを受け持つrouteが2つあれば`TW2_DUPLICATE_ROUTE`です。`/posts/:id`と`/posts/:name`も重複とみなします。
- `whenHttpRequestReceived`は、browser bridgeでは全requestを受けるため、guardにpathがなければ、名前から決まるpathを`TW2_ROUTE_FROM_NAME`の警告で示します。生成は止めません。

## Handler variableとtyped binding

handler variableはrequestごとに生成・破棄するScratch互換scalar stateです。

- nameはScratch scalarからstring castできるものだけ
- `set`はscalar inputをScratch string変換してstringを保持
- `change`はscalar inputと既存値をScratch number変換してnumberを保持
- parse済みJSON、`binary-ref`、`binary-body`を格納しない（JSON文字列の`json-text`はstringとして格納する）
- route間、request間、thread間で共有しない

未設定nameのreadはScratch互換の空文字、existsはfalseとして初期化されます。globalな初期値や前requestの値を引き継ぎません。

Structured Dataの名前付きの値も、handler variableと同じくrequestごとに生成・破棄します。値はparse済みJSONで、名前はScratch scalarを`Cast.toString`して前後の空白を除いたものです。登録したSchemaも同じです。route間、request間で共有しません（[Structured Data lowering](structured-data-lowering.ja.md)）。

JSON、record result、binary参照、resourceはcompilerが割り当てるlexical typed bindingで扱います。binding IDはdynamicなuser inputから作らず、producerより後かつ同じscope内だけで参照できます。`if`の後へbindingを持ち出す場合、継続する両branchが同じIDと型を宣言する必要があります。loop内で宣言したbindingはloop外へ漏れません。

## Control flowとresponse

- IR `if` conditionはboolean型。Scratch truthinessを暗黙適用しません。
- 各正常control-flow pathはterminal responseへちょうど1回到達します。
- response後のstatement、同一路径の2回目のresponseを拒否します。
- loop内responseを拒否します。loopは0回または複数回実行され得るためです。
- runtime error responseは後続pipelineの共通error boundaryが作るため、user response数には含めません。

## Loopとwork budget

target-neutral上限は固定です。

- `control_repeat`のloop literal bound: `0..1000`（Structured Dataの`for each`の`MAX`には固定の上限を設けません）
- loop nesting: 最大8
- route worst-case work: 最大10,000

通常statement／expressionは各1 stepです。sequenceは加算、`if`はconditionと重い方のbranch、bounded loopは`1 + maxIterations × body steps`で計算します。計算は10,000を越えた時点でsaturateし、巨大な積でnumber overflowを起こしません。target adapterはより小さい上限を要求できますが、target-neutral validatorを緩和できません。

## Capability phase

record操作やclient address参照等が必要とするlogical capabilityはIR rootに宣言されていなければ`TW2_CAPABILITY_MISSING`です。これはtarget選択前のエラーです。

IRが正しくても選択targetが要求を実装できない場合は、adapter phaseの`TW2_TARGET_CAPABILITY_UNSUPPORTED`を使います。diagnosticの`phase`はそれぞれ`target-neutral`と`target-capability`であり、fallbackや近似変換を行いません。

## binary-body lifetime

`BinaryBodyLifetimeTracker`はlexical scopeごとに`binary-body` bindingを追跡します。

- consumeは最大1回
- scope終了後の参照を拒否
- 未宣言resourceを拒否
- clone、tee、暗黙bufferは行わない

二重consumeは`TW2_BINARY_BODY_CONSUMED`、scope外利用は`TW2_BINARY_BODY_SCOPE`、未宣言利用は`TW2_BINARY_BODY_UNDECLARED`です。具体的なbinary producer／consumer IR nodeはbinary resource Issueでこのtrackerへ接続します。

## Diagnostic

target-neutral diagnosticはcode、route ID、理由、修正候補を必須とします。元blockを持つ場合はtarget index/name、block ID、opcode、任意のinput名を`sourceRef`に保持します。runtime error codeとcompile diagnostic codeを混同しません。

## ロールバック

問題時は生成を停止してbrowser bridgeを利用します。validatorだけを無効化して未検証IRを生成する経路は作りません。
