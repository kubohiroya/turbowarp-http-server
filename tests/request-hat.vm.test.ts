import VirtualMachine from '@scratch/scratch-vm';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {TurboWarpHttpServerExtension} from '../src/extension.js';
import type {BridgeRequestMessage, BridgeResponseMessage} from '../src/protocol.js';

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

function socket(): FakeWebSocket {
  const latest = sockets.at(-1);
  if (!latest) throw new Error('The extension has not connected');
  return latest;
}

function receive(path: string, timeoutMs = 5_000): void {
  const request: BridgeRequestMessage = {
    type: 'request',
    protocol: 'turbowarp-http-server',
    version: 1,
    id: path,
    method: 'GET',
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

async function load(scripts: Array<{name: string; blocks: Blocks}>): Promise<void> {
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
  await vm.loadProject({
    targets: [target('Stage', true, {}), ...scripts.map(({name, blocks}) => target(name, false, blocks))],
    monitors: [],
    extensions: [EXTENSION],
    meta: {semver: '3.0.0', vm: '0.0.0', agent: ''}
  });
  extension.connect();
}
