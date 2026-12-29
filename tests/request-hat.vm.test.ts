import VirtualMachine from '@scratch/scratch-vm';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {compileTurboWarpProjectV2} from '../src/compiler/index.js';
import {TurboWarpHttpServerExtension} from '../src/extension.js';
import type {BridgeRequestMessage, BridgeResponseMessage} from '../src/protocol.js';
import {loadGeneratedCore} from './conformance/harness.js';

/**
 * Runs the request hat in a real Scratch VM. A mocked `startHats` cannot tell whether the blocks
 * under the hat run: the hat once started and stopped at every request without any test failing.
 */

const EXTENSION = 'kubohiroyaturbowarphttpserver';
const ASSET = '00000000000000000000000000000000';

type Block = Record<string, unknown>;
type Blocks = Record<string, Block>;

const sockets: FakeWebSocket[] = [];
let vm: VirtualMachine;
let extension: TurboWarpHttpServerExtension;

class FakeWebSocket extends EventTarget {
  public static readonly OPEN = 1;
  public readonly responses: BridgeResponseMessage[] = [];
  public readyState = FakeWebSocket.OPEN;

  public constructor() {
    super();
    sockets.push(this);
  }

  public send(message: string): void {
    this.responses.push(JSON.parse(message) as BridgeResponseMessage);
  }

  public close(): void {
    this.readyState = 3;
    this.dispatchEvent(new Event('close'));
  }
}

beforeEach(() => {
  sockets.length = 0;
  vm = new VirtualMachine();
  vm.runtime.currentStepTime = 1000 / 30;
  vi.stubGlobal('WebSocket', FakeWebSocket);
  vi.stubGlobal('Scratch', {
    vm,
    BlockType: {COMMAND: 'command', REPORTER: 'reporter', BOOLEAN: 'Boolean', HAT: 'hat'},
    ArgumentType: {STRING: 'string', NUMBER: 'number'},
    Cast: {toString: String, toNumber: Number, toBoolean: Boolean},
    translate: (message: string | {default: string}) => (typeof message === 'string' ? message : message.default)
  });
  extension = new TurboWarpHttpServerExtension();
  const service = vm.extensionManager._registerInternalExtension(extension);
  vm.extensionManager._loadedExtensions.set(EXTENSION, service);
});

afterEach(() => {
  extension.dispose();
  vm.stopAll();
  vm.quit();
  vi.unstubAllGlobals();
});

describe('the request hat in a Scratch VM', () => {
  it('runs the blocks under the hat and answers', async () => {
    await load([script('a', hat(), respondWithPath())]);
    receive('/hello');
    await responses(1);
    expect(answers()).toEqual({'/hello': [200, '/hello']});
  });

  it('answers requests that arrive together, each with its own contents', async () => {
    await load([script('a', hat(), respondWithPath())]);
    for (const path of ['/1', '/2', '/3', '/4']) receive(path);
    await responses(4);
    expect(answers()).toEqual({'/1': [200, '/1'], '/2': [200, '/2'], '/3': [200, '/3'], '/4': [200, '/4']});
    expect(socket().responses.map((response) => response.id)).toEqual(['/1', '/2', '/3', '/4']);
  });

  it('keeps a script on its request while others arrive and after it has answered', async () => {
    await load([script('a', hat(), wait(0.05), respondWithPath(), wait(0.05), respondWithPath())]);
    receive('/1');
    await steps(1);
    receive('/2');
    await responses(2);
    await steps(10);
    expect(answers()).toEqual({'/1': [200, '/1'], '/2': [200, '/2']});
    expect(socket().responses).toHaveLength(2);
  });

  it('lets one of several sprites answer and reports a request that no script answers', async () => {
    await load([
      script('a', hat(), ifPath('/a', respondWithPath())),
      script('b', hat(), ifPath('/b', respondWithPath()))
    ]);
    for (const path of ['/favicon.ico', '/b', '/a']) receive(path);
    await responses(3);
    expect(answers()).toEqual({
      '/favicon.ico': [404, '{"error":"not_handled"}'],
      '/b': [200, '/b'],
      '/a': [200, '/a']
    });
  });

  it('lets a script started by broadcast and wait answer', async () => {
    await load([
      script('a', hat(), broadcastAndWait('answer')),
      script('b', whenIReceive('answer'), wait(0.05), respondWithPath())
    ]);
    receive('/1');
    receive('/2');
    await responses(2);
    expect(answers()).toEqual({'/1': [200, '/1'], '/2': [200, '/2']});
  });

  it('gives up on a script that never answers when the server does', async () => {
    await load([script('a', hat(), ifPath('/stuck', wait(60)), respondWithPath())]);
    receive('/stuck', 60);
    receive('/next', 5_000);
    await responses(1);
    expect(answers()).toEqual({'/next': [200, '/next']});
  });

  it('serves a project that polls instead of using the hat, one request at a time', async () => {
    await load([script('a', whenFlagClicked(), forever(ifRequest(respondWithPath(), respondWithPath())))]);
    vm.greenFlag();
    for (const path of ['/1', '/2', '/3']) receive(path);
    await responses(3);
    await steps(5);
    expect(answers()).toEqual({'/1': [200, '/1'], '/2': [200, '/2'], '/3': [200, '/3']});
    expect(socket().responses).toHaveLength(3);
  });

  it('forgets waiting requests when the bridge disconnects', async () => {
    await load([script('a', hat(), wait(0.05), respondWithPath())]);
    receive('/1');
    receive('/2');
    socket().close();
    extension.connect();
    receive('/3');
    await responses(1);
    await steps(10);
    expect(answers()).toEqual({'/3': [200, '/3']});
  });
});

describe('the route hat in a Scratch VM and after conversion', () => {
  const project = [
    script('any post', route('ALL', '/posts/:id'), respondWith('any post')),
    script('post', route('GET', '/posts/:id'), respondWithParameter('id')),
    script('new post', route('GET', '/posts/new'), respondWith('new post')),
    script('reply', route('GET', '/posts/:id/:番号'), respondWithParameter('番号')),
    script('board', route('GET', '掲示板'), respondWith('board')),
    script('symbols', route('GET', '/a b/c.d+(e)[f]$|^'), respondWith('symbols')),
    script('any path', route('ALL', '/:name'), respondWith('any path')),
    script('named', hat(), respondWith('named'))
  ];

  it.each([
    ['GET', '/posts/7', 'text:7'],
    ['HEAD', '/posts/7', null],
    ['GET', '/posts/new', 'text:new post'],
    ['POST', '/posts/new', 'text:any post'],
    ['DELETE', '/posts/7', 'text:any post'],
    ['GET', '/posts/%E7%8C%AB', 'text:猫'],
    ['GET', '/posts/a%2Fb', 'text:a/b'],
    ['GET', '/posts/50%25', 'text:50%'],
    ['GET', '/posts/%E7%8C', null],
    ['GET', '/posts/a+b%20c', 'text:a+b c'],
    ['GET', '/posts/7/2', 'text:2'],
    ['GET', '/%E6%8E%B2%E7%A4%BA%E6%9D%BF', 'text:board'],
    ['GET', '/a%20b/c.d+(e)[f]$%7C%5E', 'text:symbols'],
    ['GET', '/named', 'text:any path'],
    ['GET', '/POSTS', 'text:any path']
  ])('answers %s %s with the same script', async (method, path, expected) => {
    const [local, converted] = await answerTwice(project, method, path);
    expect(local).toEqual(converted);
    expect(local[0]).toBe(200);
    if (expected !== null) expect(`text:${local[1]}`).toBe(expected);
  });

  it.each([
    ['GET', '/posts/'],
    ['GET', '/posts/7/'],
    ['GET', '/posts/7/2/3'],
    ['POST', '/posts/7/2'],
    ['GET', '/Posts/7']
  ])('leaves %s %s unanswered', async (method, path) => {
    const [local, converted] = await answerTwice(project.slice(0, -2), method, path);
    expect([local[0], converted[0]]).toEqual([404, 404]);
  });

  it('starts one script, and the hat for every request only when no route fits', async () => {
    await load([
      script('all', hat(), respondWith('all')),
      script('a', route('GET', '/a'), respondWith('a')),
      script('same', route('GET', '/a'), respondWith('a'))
    ]);
    const ran = vi.spyOn(extension, 'respondWithText');
    receive('/a');
    await responses(1);
    await steps(3);
    expect(ran).toHaveBeenCalledTimes(1);
    receive('/b');
    await responses(2);
    expect(answers()).toEqual({'/a': [200, 'a'], '/b': [200, 'all']});
  });

  it('answers requests that arrive together, each with its own path parameter', async () => {
    await load([script('a', route('GET', '/posts/:id'), wait(0.05), respondWithParameter('id'))]);
    for (const path of ['/posts/1', '/posts/2', '/none', '/posts/3']) receive(path);
    await responses(4);
    expect(answers()).toEqual({
      '/posts/1': [200, '1'],
      '/posts/2': [200, '2'],
      '/none': [404, '{"error":"not_handled"}'],
      '/posts/3': [200, '3']
    });
  });
});

describe('branches, operators and HTML in a Scratch VM and after conversion', () => {
  const id = value('pathParameter', {NAME: 'id'});
  const grade = script(
    'grade',
    route('GET', '/grade/:id'),
    branch(operator('operator_equals', {OPERAND1: id, OPERAND2: 'ABSENT'}), [respondWithValue('absent')], [
      branch(operator('operator_gt', {OPERAND1: id, OPERAND2: '79'}), [respondWithValue('pass')], [respondWithValue('fail')])
    ])
  );
  const status = script(
    'status',
    route('GET', '/status/:id'),
    branch(operator('operator_contains', {STRING1: id, STRING2: 'x'}), [setStatus('400')]),
    respondWithValue('done')
  );
  const early = script(
    'early',
    route('GET', '/early/:id'),
    branch(operator('operator_lt', {OPERAND1: id, OPERAND2: '0'}), [respondWithValue('negative'), stopThisScript()]),
    respondWithValue(operator('operator_join', {STRING1: 'next:', STRING2: operator('operator_add', {NUM1: id, NUM2: '1'})}))
  );
  const page = script(
    'page',
    route('GET', '/page/:id'),
    respondWithValue(value('renderHtmlDocument', {
      TITLE: id,
      BODY: value('htmlAppendChild', {
        PARENT: value('htmlSetAttribute', {
          NODE: value('htmlSetAttribute', {NODE: value('newHtmlElement', {TAG: 'a'}), NAME: 'title', VALUE: id}),
          NAME: 'href',
          VALUE: id
        }),
        CHILD: value('htmlText', {TEXT: id})
      })
    }))
  );
  const markup = '<script>alert("1")</script>';

  it.each([
    ['/grade/80', 200, 'pass'],
    ['/grade/9', 200, 'fail'],
    ['/grade/absent', 200, 'absent'],
    ['/status/x', 400, 'done'],
    ['/status/y', 200, 'done'],
    ['/early/-1', 200, 'negative'],
    ['/early/41', 200, 'next:42'],
    ['/early/word', 200, 'next:1'],
    [`/page/${encodeURIComponent('javascript:alert(1)')}`, 200, '<a title="javascript:alert(1)">javascript:alert(1)</a>'],
    [`/page/${encodeURIComponent(markup)}`, 200, '&lt;script&gt;alert(&quot;1&quot;)&lt;/script&gt;</a>']
  ])('answers %s with %i and %s', async (path, code, text) => {
    const [local, converted] = await answerTwice([grade, status, early, page], 'GET', path);
    expect(converted).toEqual(local);
    expect(local[0]).toBe(code);
    expect(local[1]).toContain(text);
    expect(local[1]).not.toContain('<script');
  });

  it('gives each request its own number, the same one however often it is read', async () => {
    const number = value('currentRequestId', {});
    const compiled = compileTurboWarpProjectV2(await load([
      script('a', route('GET', '/a'), respondWithValue(operator('operator_join', {STRING1: number, STRING2: operator('operator_join', {STRING1: ' ', STRING2: number})})))
    ]));
    const core = await loadGeneratedCore(compiled.ir);
    const read = async (): Promise<string[]> => (await core.request({method: 'GET', url: 'http://127.0.0.1/a'})).bodyText.split(' ');
    const [[first, again], [second]] = [await read(), await read()];
    expect(first).toMatch(/^[0-9a-f-]{36}$/u);
    expect(again).toBe(first);
    expect(second).not.toBe(first);
  });

  const answer = respondWithValue('x');
  const yes = operator('operator_equals', {OPERAND1: id, OPERAND2: '1'});
  it.each([
    ['a branch without an answer', [branch(yes, [answer])], 'TW2_MISSING_RESPONSE'],
    ['"stop" before an answer', [branch(yes, [stopThisScript()]), answer], 'TW2_MISSING_RESPONSE'],
    ['a block after an answered branch', [branch(yes, [answer]), answer], 'TW2_RESPONSE_NOT_LAST'],
    ['a block after an answer', [branch(yes, [answer, setStatus('400')], [answer])], 'TW2_RESPONSE_NOT_LAST']
  ])('stops at %s', async (_name, parts, code) => {
    const compiled = compileTurboWarpProjectV2(await load([script('a', route('GET', '/a/:id'), ...parts)]));
    expect(compiled.diagnostics.map((item) => item.code)).toEqual([code]);
  });

  it('warns that the clock is that of the server', async () => {
    const compiled = compileTurboWarpProjectV2(await load([
      script('a', route('GET', '/a'), respondWithValue({opcode: 'sensing_current', inputs: {}, fields: {CURRENTMENU: ['HOUR', null]}}))
    ]));
    expect(compiled.diagnostics).toEqual([]);
    expect(compiled.warnings.map(({code}) => code)).toContain('TW2_SERVER_TIME_ZONE');
  });
});

/** The status and text from the project running in the VM, and from the application generated from it. */
async function answerTwice(
  scripts: Array<{name: string; blocks: Blocks}>,
  method: string,
  path: string
): Promise<[[number, string], [number, string]]> {
  const project = await load(scripts);
  receive(path, 5_000, method);
  await responses(1);
  const {status, body} = socket().responses[0]!;
  const compiled = compileTurboWarpProjectV2(project);
  expect(compiled.diagnostics).toEqual([]);
  const converted = await (await loadGeneratedCore(compiled.ir)).request({method, url: `http://127.0.0.1:8787${path}`});
  // The bridge drops the body of an answer to HEAD, as every HTTP server does.
  const text = body.kind === 'text' && method !== 'HEAD' ? body.text : '';
  return [[status, text], [converted.status, converted.bodyText]];
}

function socket(): FakeWebSocket {
  const latest = sockets.at(-1);
  if (!latest) throw new Error('The extension has not connected');
  return latest;
}

function receive(path: string, timeoutMs = 5_000, method = 'GET'): void {
  const request: BridgeRequestMessage = {
    type: 'request',
    protocol: 'turbowarp-http-server',
    version: 1,
    id: path,
    method,
    url: `http://127.0.0.1:8787${path}`,
    path,
    route: path,
    pathParams: {},
    query: {},
    headers: {},
    body: {kind: 'empty'},
    clientAddress: '',
    timeoutMs
  };
  socket().dispatchEvent(new MessageEvent('message', {data: JSON.stringify(request)}));
}

function answers(): Record<string, [number, string]> {
  return Object.fromEntries(
    socket().responses.map(({id, status, body}) => [id, [status, body.kind === 'text' ? body.text : body.kind]])
  );
}

async function responses(count: number): Promise<void> {
  for (let step = 0; step < 300 && socket().responses.length < count; step += 1) await steps(1);
  expect(socket().responses.length).toBeGreaterThanOrEqual(count);
}

async function steps(count: number): Promise<void> {
  for (let step = 0; step < count; step += 1) {
    vm.runtime._step();
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

/** Blocks of one stack, first block first. `$` in an ID is replaced with the ID of the stack. */
type Part = (id: string) => Blocks;

function script(name: string, ...parts: Part[]): {name: string; blocks: Blocks} {
  return {name, blocks: {...stack(name, parts, null)}};
}

function stack(id: string, parts: readonly Part[], parent: string | null): Blocks {
  const blocks: Blocks = {};
  parts.forEach((part, index) => {
    const blockId = `${id}.${index}`;
    Object.assign(blocks, part(blockId));
    Object.assign(blocks[blockId] ?? {}, {
      next: index + 1 < parts.length ? `${id}.${index + 1}` : null,
      parent: index === 0 ? parent : `${id}.${index - 1}`,
      topLevel: index === 0 && parent === null,
      ...(index === 0 && parent === null ? {x: 0, y: 0} : {})
    });
  });
  return blocks;
}

function block(opcode: string, inputs: Block = {}, fields: Block = {}): Block {
  return {opcode, inputs, fields, next: null, parent: null, shadow: false, topLevel: false};
}

function reporter(id: string, name: string, parent: string): Blocks {
  return {[id]: {...block(`${EXTENSION}_${name}`), parent}};
}

function hat(): Part {
  return (id) => ({[id]: block(`${EXTENSION}_whenHttpRequestReceived`)});
}

function route(method: string, path: string): Part {
  return (id) => ({[id]: block(`${EXTENSION}_whenHttpRouteRequested`, {PATH: [1, [10, path]]}, {METHOD: [method, null]})});
}

function respondWith(text: string): Part {
  return (id) => ({[id]: block(`${EXTENSION}_respondWithText`, {BODY: [1, [10, text]]})});
}

function respondWithParameter(name: string): Part {
  return (id) => ({
    [id]: block(`${EXTENSION}_respondWithText`, {BODY: [3, `${id}.parameter`, [10, '']]}),
    [`${id}.parameter`]: {...block(`${EXTENSION}_pathParameter`, {NAME: [1, [10, name]]}), parent: id}
  });
}

/** A reporter, or the text typed into the slot. */
type Value = string | {opcode: string; inputs: Record<string, Value>; fields?: Block};

function operator(opcode: string, inputs: Record<string, Value>): Value {
  return {opcode, inputs};
}

function value(name: string, inputs: Record<string, Value>): Value {
  return {opcode: `${EXTENSION}_${name}`, inputs};
}

/** Adds the reporters in the slots of a block, and returns its inputs. */
function slots(blocks: Blocks, owner: string, values: Record<string, Value>): Block {
  return Object.fromEntries(
    Object.entries(values).map(([name, item]) => {
      if (typeof item === 'string') return [name, [1, [10, item]]];
      const id = `${owner}.${name}`;
      blocks[id] = {...block(item.opcode, slots(blocks, id, item.inputs), item.fields), parent: owner};
      return [name, name === 'CONDITION' ? [2, id] : [3, id, [10, '']]];
    })
  );
}

function command(opcode: string, values: Record<string, Value>, fields: Block = {}): Part {
  return (id) => {
    const blocks: Blocks = {};
    blocks[id] = block(opcode, slots(blocks, id, values), fields);
    return blocks;
  };
}

function respondWithValue(body: Value): Part {
  return command(`${EXTENSION}_respondWithText`, {BODY: body});
}

function setStatus(status: string): Part {
  return command(`${EXTENSION}_setHttpStatus`, {STATUS: status});
}

function stopThisScript(): Part {
  return command('control_stop', {}, {STOP_OPTION: ['this script', null]});
}

function branch(condition: Value, then: Part[], otherwise?: Part[]): Part {
  return (id) => {
    const blocks: Blocks = {};
    blocks[id] = block(otherwise ? 'control_if_else' : 'control_if', {
      ...slots(blocks, id, {CONDITION: condition}),
      SUBSTACK: [2, `${id}.then.0`],
      ...(otherwise ? {SUBSTACK2: [2, `${id}.else.0`]} : {})
    });
    return {...blocks, ...stack(`${id}.then`, then, id), ...(otherwise ? stack(`${id}.else`, otherwise, id) : {})};
  };
}

function whenFlagClicked(): Part {
  return (id) => ({[id]: block('event_whenflagclicked')});
}

function whenIReceive(message: string): Part {
  return (id) => ({[id]: block('event_whenbroadcastreceived', {}, {BROADCAST_OPTION: [message, message]})});
}

function broadcastAndWait(message: string): Part {
  return (id) => ({[id]: block('event_broadcastandwait', {BROADCAST_INPUT: [1, [11, message, message]]})});
}

function wait(seconds: number): Part {
  return (id) => ({[id]: block('control_wait', {DURATION: [1, [5, String(seconds)]]})});
}

function respondWithPath(): Part {
  return (id) => ({
    [id]: block(`${EXTENSION}_respondWithText`, {BODY: [3, `${id}.path`, [10, '']]}),
    ...reporter(`${id}.path`, 'currentRequestPath', id)
  });
}

function ifPath(path: string, ...parts: Part[]): Part {
  return (id) => ({
    [id]: block('control_if', {CONDITION: [2, `${id}.equals`], SUBSTACK: [2, `${id}.then.0`]}),
    [`${id}.equals`]: {...block('operator_equals', {OPERAND1: [3, `${id}.path`, [10, '']], OPERAND2: [1, [10, path]]}), parent: id},
    ...reporter(`${id}.path`, 'currentRequestPath', `${id}.equals`),
    ...stack(`${id}.then`, parts, id)
  });
}

function ifRequest(...parts: Part[]): Part {
  return (id) => ({
    [id]: block('control_if', {CONDITION: [2, `${id}.some`], SUBSTACK: [2, `${id}.then.0`]}),
    [`${id}.some`]: {...block('operator_gt', {OPERAND1: [3, `${id}.id`, [10, '']], OPERAND2: [1, [10, '']]}), parent: id},
    ...reporter(`${id}.id`, 'currentRequestId', `${id}.some`),
    ...stack(`${id}.then`, parts, id)
  });
}

function forever(...parts: Part[]): Part {
  return (id) => ({[id]: block('control_forever', {SUBSTACK: [2, `${id}.do.0`]}), ...stack(`${id}.do`, parts, id)});
}

async function load(scripts: Array<{name: string; blocks: Blocks}>): Promise<object> {
  const target = (name: string, isStage: boolean, blocks: Blocks): Block => ({
    isStage,
    name,
    variables: {},
    lists: {},
    broadcasts: isStage ? {answer: 'answer'} : {},
    blocks,
    comments: {},
    currentCostume: 0,
    costumes: [{name, assetId: ASSET, md5ext: `${ASSET}.svg`, dataFormat: 'svg', rotationCenterX: 0, rotationCenterY: 0}],
    sounds: [],
    volume: 100,
    layerOrder: isStage ? 0 : 1,
    ...(isStage
      ? {tempo: 60, videoTransparency: 50, videoState: 'off', textToSpeechLanguage: null}
      : {visible: true, x: 0, y: 0, size: 100, direction: 90, draggable: false, rotationStyle: 'all around'})
  });
  const project = {
    targets: [target('Stage', true, {}), ...scripts.map(({name, blocks}) => target(name, false, blocks))],
    monitors: [],
    extensions: [EXTENSION],
    meta: {semver: '3.0.0', vm: '0.0.0', agent: ''}
  };
  // The VM changes the project that it loads.
  await vm.loadProject(structuredClone(project));
  extension.connect();
  return project;
}
