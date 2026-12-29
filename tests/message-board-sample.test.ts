import {readFile} from 'node:fs/promises';
import VirtualMachine from '@scratch/scratch-vm';
import {IDBFactory, IDBKeyRange} from 'fake-indexeddb';
import {afterAll, beforeAll, describe, expect, it, vi} from 'vitest';
import {compileTurboWarpProjectV2, detectProjectExtensions, readSb3Project, validateDeployIrV2Subset} from '../src/compiler/index.js';
import {TurboWarpHttpServerExtension} from '../src/extension.js';
import type {BridgeRequestMessage, BridgeResponseMessage} from '../src/protocol.js';
import {loadGeneratedCore} from './conformance/harness.js';

/**
 * Runs samples/message-board in a Scratch VM with the extensions that the SB3 carries, and as the
 * application generated from it. Both must answer the same requests in the same way.
 */
const SAMPLE = 'samples/message-board';

interface Answer {
  status: number;
  text: string;
}
type Send = (method: string, path: string, body?: string) => Promise<Answer>;
interface Extension {
  getInfo(): Record<string, unknown>;
  dispose?(): void;
}

const sockets: FakeWebSocket[] = [];
let vm: VirtualMachine;
let extension: TurboWarpHttpServerExtension;
let requestNumber = 0;

class FakeWebSocket extends EventTarget {
  public static readonly OPEN = 1;
  public readonly responses: BridgeResponseMessage[] = [];
  public readyState = FakeWebSocket.OPEN;

  public constructor(public readonly url: string) {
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

async function startInVm(): Promise<Send> {
  vm = new VirtualMachine();
  vm.runtime.currentStepTime = 1000 / 30;
  const registered: Extension[] = [];
  const translate = Object.assign(
    (message: string | {default: string}) => (typeof message === 'string' ? message : message.default),
    {setup: () => undefined}
  );
  vi.stubGlobal('WebSocket', FakeWebSocket);
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('IDBKeyRange', IDBKeyRange);
  vi.stubGlobal('Scratch', {
    vm,
    BlockType: {COMMAND: 'command', REPORTER: 'reporter', BOOLEAN: 'Boolean', HAT: 'hat', LOOP: 'loop'},
    ArgumentType: {STRING: 'string', NUMBER: 'number', BOOLEAN: 'Boolean'},
    Cast: {
      toString: String,
      toNumber: (value: unknown) => Number(value) || 0,
      toBoolean: (value: unknown) => value === true || value === 'true'
    },
    extensions: {unsandboxed: true, register: (item: Extension) => registered.push(item)},
    translate
  });
  extension = new TurboWarpHttpServerExtension();
  registered.push(extension);
  for (const file of ['kvs', 'structured-data']) {
    (0, eval)(await readFile(`samples/dependencies/${file}.js`, 'utf8'));
  }
  await vi.waitFor(() => expect(registered).toHaveLength(3));
  for (const item of registered) {
    const service = vm.extensionManager._registerInternalExtension(item);
    vm.extensionManager._loadedExtensions.set(String(item.getInfo().id), service);
  }
  await vm.loadProject(await readProject());
  vm.greenFlag();
  await until(() => sockets.length > 0);
  expect(sockets[0]?.url).toBe('ws://127.0.0.1:8787/ws');
  return async (method, path, body) => {
    const socket = sockets.at(-1)!;
    const id = `request-${(requestNumber += 1)}`;
    const request: BridgeRequestMessage = {
      type: 'request',
      protocol: 'turbowarp-http-server',
      version: 1,
      id,
      method,
      url: `http://127.0.0.1:8787${path}`,
      path,
      route: path,
      pathParams: {},
      query: {},
      headers: {},
      body: body === undefined ? {kind: 'empty'} : {kind: 'text', text: body},
      clientAddress: '',
      timeoutMs: 5_000
    };
    socket.dispatchEvent(new MessageEvent('message', {data: JSON.stringify(request)}));
    const find = (): BridgeResponseMessage | undefined => socket.responses.find((response) => response.id === id);
    await until(() => find() !== undefined);
    const {status, body: answer} = find()!;
    return {status, text: answer.kind === 'text' ? answer.text : answer.kind};
  };
}

async function startConverted(): Promise<Send> {
  const project = JSON.parse(await readSb3Project(await readFile(`${SAMPLE}.sb3`))) as unknown;
  const compiled = compileTurboWarpProjectV2(project, (await detectProjectExtensions(project)).registry);
  expect(compiled.diagnostics).toEqual([]);
  expect(compiled.warnings).toEqual([]);
  expect(validateDeployIrV2Subset(compiled.ir)).toEqual([]);
  const values = new Map<string, string>();
  const core = await loadGeneratedCore(compiled.ir, {
    keyValues: () => ({
      get: async (_namespace: string, key: string) => values.get(key) ?? null,
      set: async (_namespace: string, key: string, value: string) => void values.set(key, value),
      list: async () => [...values.keys()].sort()
    })
  });
  return async (method, path, body) => {
    const response = await core.request({
      method,
      url: `http://127.0.0.1:8787${path}`,
      ...(body === undefined ? {} : {bodyText: body})
    });
    return {status: response.status, text: response.bodyText};
  };
}

afterAll(() => {
  extension.dispose();
  vm.stopAll();
  vm.quit();
  vi.unstubAllGlobals();
});

describe('the message board sample', () => {
  let targets: Send[];

  beforeAll(async () => {
    targets = [await startConverted(), await startInVm()];
  });

  /** The answer, which the VM and the generated application must agree on. */
  async function both(method: string, path: string, body?: string): Promise<Answer> {
    const answers: Answer[] = [];
    for (const send of targets) answers.push(await send(method, path, body));
    expect(answers[1]).toEqual(answers[0]);
    return answers[0]!;
  }
  const post = (name: string, message: string): Promise<Answer> => both('POST', '/posts', JSON.stringify({name, message}));

  it('starts empty, then lists what was posted, oldest first', async () => {
    expect((await both('GET', '/')).text).toContain('<p>0 / 40 件</p><ul></ul>');
    expect(await post('太郎', 'こんにちは')).toEqual({status: 201, text: '投稿しました。'});
    // The key starts with the time, in days; the next post needs a later one.
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect((await post('花子', '<img src=x onerror=alert(1)>')).status).toBe(201);
    const page = await both('GET', '/');
    expect(page.status).toBe(200);
    expect(page.text).toContain(
      '<p>2 / 40 件</p><ul><li><strong>太郎</strong> こんにちは</li><li><strong>花子</strong> &lt;img src=x onerror=alert(1)&gt;</li></ul>'
    );
  });

  it.each([
    ['no JSON', 'hello'],
    ['no body', undefined],
    ['no message', '{"name":"a"}'],
    ['an empty name', '{"name":"","message":"b"}'],
    ['a long message', JSON.stringify({name: 'a', message: 'x'.repeat(241)})],
    ['an extra field', '{"name":"a","message":"b","admin":true}']
  ])('refuses a post with %s, also right after a good one', async (_name, body) => {
    const before = await both('GET', '/');
    expect((await both('POST', '/posts', body)).status).toBe(400);
    expect(await both('GET', '/')).toEqual(before);
  });

  it('takes 40 posts and refuses the next one', async () => {
    for (let index = 2; index < 40; index += 1) {
      expect((await post('a', String(index))).status).toBe(201);
    }
    expect(await post('a', 'one too many')).toEqual({status: 409, text: '投稿がいっぱいです。'});
    for (const send of targets) {
      const {text} = await send('GET', '/');
      expect(text).toContain('<p>40 / 40 件</p>');
      expect(text.split('<li>')).toHaveLength(41);
    }
  }, 30_000);
});

async function readProject(): Promise<object> {
  const project = JSON.parse(await readFile(`${SAMPLE}/project.json`, 'utf8')) as {
    targets: Array<{costumes: Array<{assetId: string; md5ext: string}>}>;
    extensions: string[];
  };
  // The build script fills these in for the SB3.
  project.extensions = ['kubohiroyakvs', 'kubohiroyastructureddata', 'kubohiroyaturbowarphttpserver'];
  for (const costume of project.targets.flatMap((target) => target.costumes)) {
    costume.assetId = '0'.repeat(32);
    costume.md5ext = `${costume.assetId}.svg`;
  }
  return project;
}

async function until(done: () => boolean): Promise<void> {
  for (let step = 0; step < 600 && !done(); step += 1) {
    vm.runtime._step();
    await new Promise((resolve) => setTimeout(resolve, 2));
  }
  expect(done()).toBe(true);
}
