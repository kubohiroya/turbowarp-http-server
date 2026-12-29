import {execFile, spawn, type ChildProcess} from 'node:child_process';
import {createServer} from 'node:net';
import {mkdtemp, mkdir, rm, symlink, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname, join, resolve} from 'node:path';
import {promisify} from 'node:util';
import {compileDeployIrV2, JSON_VALUE_TYPE_V2, type DeployIrV2, type ExpressionIrV2} from '../src/compiler/index.js';

const execFileAsync = promisify(execFile);
const STRUCTURED_REQUESTS: ReadonlyArray<readonly [body: string, status: number, expected: string]> = [
  ['name: x\ncount: 1', 200, 'count: 1\nname: "x"'],
  ['count: x', 422, '{"error":{"code":"SCHEMA_VALIDATION_FAILED"}}'],
  ['[', 422, '{"error":{"code":"INVALID_YAML"}}']
];
const root = resolve('.');
const binaries = {
  firebase: resolve('node_modules/.bin/firebase'),
  tsc: resolve('node_modules/.bin/tsc'),
  tsx: resolve('node_modules/.bin/tsx'),
  wrangler: resolve('node_modules/.bin/wrangler')
};
const requestedTarget = process.argv[2];
const targets =
  requestedTarget === undefined
    ? ['cloudflare-workers', 'firebase-functions'] as const
    : requestedTarget === 'cloudflare-workers' || requestedTarget === 'firebase-functions'
      ? [requestedTarget]
      : fail('Usage: pnpm test:conformance:target-runtime [cloudflare-workers|firebase-functions]');

for (const target of targets) {
  const directory = await mkdtemp(join(tmpdir(), `tw-${target}-runtime-`));
  try {
    const result = compileDeployIrV2(targetIr(), {target});
    if (!result.ok) throw new Error(`${target} generation failed: ${JSON.stringify(result.diagnostics)}`);
    await writeProject(directory, result.files);
    if (target === 'cloudflare-workers') await checkCloudflare(directory);
    else await checkFirebase(directory);
    console.log(`${target}: runtime smoke passed`);
  } finally {
    await rm(directory, {recursive: true, force: true});
  }
  if (target === 'cloudflare-workers') await checkMessageBoard();
}

async function checkCloudflare(directory: string): Promise<void> {
  await prepareWorker(directory, 'target-runtime-db');
  await withWorker(directory, exerciseRoutes);
}

/** The way a person goes from the SB3 file to a running application, short of the deployment itself. */
async function checkMessageBoard(): Promise<void> {
  const directory = await mkdtemp(join(tmpdir(), 'tw-message-board-runtime-'));
  try {
    await execute(
      binaries.tsx,
      [
        'src/cli.ts', 'compile',
        '--input', 'samples/message-board.sb3',
        '--output', directory,
        '--name', 'message-board',
        '--target', 'cloudflare-workers'
      ],
      root
    );
    await prepareWorker(directory, 'message-board-db');
    await withWorker(directory, exerciseMessageBoard);
    // Posts are in the database, not in the memory of the Worker.
    await withWorker(directory, async (origin) => expectPosts(await readBoard(origin), 12));
    console.log('cloudflare-workers: message board sample passed');
  } finally {
    await rm(directory, {recursive: true, force: true});
  }
}

async function exerciseMessageBoard(origin: string): Promise<void> {
  const post = async (body: string): Promise<number> => (await fetch(`${origin}/posts`, {method: 'POST', body})).status;
  const message = (text: string): string => JSON.stringify({name: '花子', message: text});
  const expectStatus = (received: number, expected: number, what: string): void => {
    if (received !== expected) throw new Error(`${what} returned ${received}, not ${expected}.`);
  };

  expectPosts(await readBoard(origin), 0);
  expectStatus(await post(message('こんにちは')), 201, 'The first post');
  expectStatus(await post(message('<script>alert(1)</script>')), 201, 'A post with HTML');
  expectStatus(await post(message('x'.repeat(241))), 400, 'A post that is too long');
  expectStatus(await post('no JSON'), 400, 'A post without JSON');
  const page = await readBoard(origin);
  expectPosts(page, 2);
  if (!page.includes('<li><strong>花子</strong> こんにちは</li><li><strong>花子</strong> &lt;script&gt;alert(1)&lt;/script&gt;</li>')) {
    throw new Error(`The board does not show the posts in order and as text: ${page}`);
  }

  const together = await Promise.all(Array.from({length: 10}, (_, index) => post(message(String(index)))));
  for (const status of together) expectStatus(status, 201, 'One of ten posts at the same time');
  expectPosts(await readBoard(origin), 12);
}

async function readBoard(origin: string): Promise<string> {
  const response = await fetch(origin);
  const page = await response.text();
  if (response.status !== 200) throw new Error(`The board returned ${response.status}: ${page}`);
  return page;
}

function expectPosts(page: string, count: number): void {
  const items = page.split('<li>').length - 1;
  if (items !== count || !page.includes(`<p>${count} / 40 件</p>`)) {
    throw new Error(`The board shows ${items} posts, not ${count}: ${page}`);
  }
}

async function prepareWorker(directory: string, database: string): Promise<void> {
  await symlink(resolve('node_modules'), join(directory, 'node_modules'));
  await execute(binaries.tsc, ['--project', join(directory, 'tsconfig.json')], root);
  await execute(
    binaries.wrangler,
    ['d1', 'migrations', 'apply', database, '--local'],
    directory,
    wranglerEnvironment(directory)
  );
}

function wranglerEnvironment(directory: string): NodeJS.ProcessEnv {
  return {
    ...process.env,
    CI: 'true',
    WRANGLER_LOG_PATH: join(directory, 'wrangler.log'),
    WRANGLER_SEND_METRICS: 'false'
  };
}

async function withWorker(directory: string, exercise: (origin: string) => Promise<void>): Promise<void> {
  const port = await freePort();
  const server = start(
    binaries.wrangler,
    ['dev', '--local', '--ip', '127.0.0.1', '--port', String(port)],
    directory,
    wranglerEnvironment(directory)
  );
  try {
    const origin = `http://127.0.0.1:${port}`;
    await waitForServer(origin, server);
    try {
      await exercise(origin);
    } catch (error) {
      throw new Error(`${String(error)}\nRuntime output:\n${runtimeOutput(server)}`);
    }
  } finally {
    await terminate(server);
  }
}

async function checkFirebase(directory: string): Promise<void> {
  await symlink(resolve('node_modules'), join(directory, 'functions/node_modules'));
  await execute(binaries.tsc, ['--project', join(directory, 'functions/tsconfig.json')], root);
  const allocatedPorts = await freePorts(5);
  const ports = {
    functions: allocatedPorts[0]!,
    firestore: allocatedPorts[1]!,
    storage: allocatedPorts[2]!,
    hub: allocatedPorts[3]!,
    logging: allocatedPorts[4]!
  };
  await writeFile(
    join(directory, 'firebase.runtime.json'),
    `${JSON.stringify({
      functions: {source: 'functions'},
      firestore: {rules: 'firestore.rules', indexes: 'firestore.indexes.json'},
      storage: {rules: 'storage.rules'},
      emulators: {
        functions: {host: '127.0.0.1', port: ports.functions},
        firestore: {host: '127.0.0.1', port: ports.firestore},
        storage: {host: '127.0.0.1', port: ports.storage},
        hub: {host: '127.0.0.1', port: ports.hub},
        logging: {host: '127.0.0.1', port: ports.logging},
        ui: {enabled: false}
      }
    }, null, 2)}\n`
  );
  const project = 'demo-target-runtime';
  const client = join(directory, 'runtime-client.mjs');
  const origin = `http://127.0.0.1:${ports.functions}/${project}/us-central1/api`;
  await writeFile(client, runtimeClientSource(origin));
  await execute(
    binaries.firebase,
    [
      'emulators:exec',
      '--project', project,
      '--only', 'functions,firestore,storage',
      '--config', 'firebase.runtime.json',
      'node runtime-client.mjs'
    ],
    directory,
    {...process.env, ASSET_BUCKET: `${project}.appspot.com`, CI: 'true'},
    180_000
  );
}

async function exerciseRoutes(origin: string): Promise<void> {
  const record = await fetch(`${origin}/records`, {method: 'POST'});
  if (record.status !== 200) throw new Error(`record route returned ${record.status}: ${await record.text()}`);
  const recordBody = await record.json() as {collection?: unknown; id?: unknown};
  if (recordBody.collection !== 'records' || typeof recordBody.id !== 'string') {
    throw new Error(`record route returned an invalid body: ${JSON.stringify(recordBody)}`);
  }

  const bytes = new TextEncoder().encode('target-runtime-smoke');
  const object = await fetch(`${origin}/objects`, {
    method: 'PUT',
    headers: {'content-type': 'application/octet-stream'},
    body: bytes
  });
  if (object.status !== 200) throw new Error(`object route returned ${object.status}: ${await object.text()}`);
  const objectBody = await object.json() as {key?: unknown; namespace?: unknown; revision?: unknown; size?: unknown};
  if (
    objectBody.namespace !== 'asset' ||
    objectBody.key !== 'fixture.bin' ||
    objectBody.size !== bytes.byteLength ||
    typeof objectBody.revision !== 'string'
  ) {
    throw new Error(`object route returned an invalid body: ${JSON.stringify(objectBody)}`);
  }

  for (const [body, status, expected] of STRUCTURED_REQUESTS) {
    const response = await fetch(`${origin}/structured`, {method: 'POST', body});
    const received = await response.text();
    if (response.status !== status || received !== expected) {
      throw new Error(`structured route returned ${response.status} for ${JSON.stringify(body)}: ${received}`);
    }
  }
}

function runtimeClientSource(origin: string): string {
  return `const origin = ${JSON.stringify(origin)};
const record = await fetch(origin + '/records', {method: 'POST'});
if (record.status !== 200) throw new Error('record route returned ' + record.status + ': ' + await record.text());
const recordBody = await record.json();
if (recordBody.collection !== 'records' || typeof recordBody.id !== 'string') {
  throw new Error('record route returned an invalid body: ' + JSON.stringify(recordBody));
}
const bytes = new TextEncoder().encode('target-runtime-smoke');
const object = await fetch(origin + '/objects', {
  method: 'PUT', headers: {'content-type': 'application/octet-stream'}, body: bytes
});
if (object.status !== 200) throw new Error('object route returned ' + object.status + ': ' + await object.text());
const objectBody = await object.json();
if (objectBody.namespace !== 'asset' || objectBody.key !== 'fixture.bin' || objectBody.size !== bytes.byteLength || typeof objectBody.revision !== 'string') {
  throw new Error('object route returned an invalid body: ' + JSON.stringify(objectBody));
}
for (const [body, status, expected] of ${JSON.stringify(STRUCTURED_REQUESTS)}) {
  const response = await fetch(origin + '/structured', {method: 'POST', body});
  const received = await response.text();
  if (response.status !== status || received !== expected) {
    throw new Error('structured route returned ' + response.status + ' for ' + JSON.stringify(body) + ': ' + received);
  }
}
`;
}

async function writeProject(directory: string, files: Readonly<Record<string, string>>): Promise<void> {
  for (const [path, contents] of Object.entries(files)) {
    const destination = join(directory, path);
    await mkdir(dirname(destination), {recursive: true});
    await writeFile(destination, contents);
  }
}

async function execute(
  executable: string,
  args: string[],
  cwd: string,
  env = process.env,
  timeout = 60_000
): Promise<void> {
  try {
    await execFileAsync(executable, args, {cwd, env, timeout, maxBuffer: 10 * 1024 * 1024});
  } catch (error) {
    const output =
      typeof error === 'object' && error !== null
        ? `${'stdout' in error ? String(error.stdout) : ''}${'stderr' in error ? String(error.stderr) : ''}`
        : String(error);
    throw new Error(`${executable} ${args.join(' ')} failed:\n${output}`);
  }
}

function start(executable: string, args: string[], cwd: string, env: NodeJS.ProcessEnv): ChildProcess {
  const child = spawn(executable, args, {cwd, env, stdio: ['ignore', 'pipe', 'pipe']});
  let output = '';
  child.stdout?.on('data', (chunk: Buffer) => { output = appendOutput(output, chunk); });
  child.stderr?.on('data', (chunk: Buffer) => { output = appendOutput(output, chunk); });
  Object.assign(child, {runtimeOutput: () => output});
  return child;
}

async function waitForServer(origin: string, child: ChildProcess): Promise<void> {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`runtime exited early:\n${runtimeOutput(child)}`);
    try {
      await fetch(origin);
      return;
    } catch {
      await new Promise((resolveDelay) => setTimeout(resolveDelay, 200));
    }
  }
  throw new Error(`runtime did not become ready:\n${runtimeOutput(child)}`);
}

async function terminate(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null) return;
  child.kill('SIGTERM');
  await Promise.race([
    new Promise<void>((resolveExit) => child.once('exit', () => resolveExit())),
    new Promise<void>((resolveDelay) => setTimeout(resolveDelay, 5_000))
  ]);
  if (child.exitCode === null) child.kill('SIGKILL');
}

function runtimeOutput(child: ChildProcess): string {
  const value = (child as ChildProcess & {runtimeOutput?: () => string}).runtimeOutput;
  return value?.() ?? '';
}

function appendOutput(current: string, chunk: Buffer): string {
  return `${current}${chunk.toString()}`.slice(-20_000);
}

async function freePort(): Promise<number> {
  return await new Promise<number>((resolvePort, rejectPort) => {
    const server = createServer();
    server.once('error', rejectPort);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (address === null || typeof address === 'string') {
        server.close();
        rejectPort(new Error('Could not allocate a local port.'));
        return;
      }
      server.close((error) => error === undefined ? resolvePort(address.port) : rejectPort(error));
    });
  });
}

async function freePorts(count: number): Promise<number[]> {
  const ports = new Set<number>();
  while (ports.size < count) ports.add(await freePort());
  return [...ports];
}

function fail(message: string): never {
  throw new Error(message);
}

function targetIr(): DeployIrV2 {
  const text = (value: string): ExpressionIrV2 => ({kind: 'literal', valueType: 'string', value});
  const schema = {id: text('smoke'), version: text('1.0.0')};
  return {
    version: 2,
    name: 'target-runtime',
    auth: {kind: 'none'},
    capabilities: [{kind: 'object-storage'}, {kind: 'record-store'}, {kind: 'streaming-body'}],
    routes: [
      {
        id: 'create', method: 'POST', path: '/records', auth: 'public',
        body: [
          {
            kind: 'record-create', collection: 'records',
            data: {kind: 'literal', valueType: 'json-object', value: {}},
            result: {id: 'created', type: {kind: 'value', valueType: 'json-object'}}
          },
          {kind: 'respond', format: 'json', body: {kind: 'binding', valueType: 'json-object', binding: 'created'}}
        ]
      },
      {
        id: 'upload', method: 'PUT', path: '/objects', auth: 'public',
        body: [
          {
            kind: 'request-body-binary', maxBytes: 1024,
            result: {id: 'body', type: {kind: 'resource', resourceType: 'binary-body'}}
          },
          {
            kind: 'asset-object-put', locator: {namespace: 'asset', key: 'fixture.bin'}, body: 'body',
            metadata: {contentType: 'application/octet-stream'}, maxBytes: 1024,
            result: {id: 'stored', type: {kind: 'value', valueType: 'binary-ref'}}
          },
          {kind: 'respond', format: 'json', body: {kind: 'binding', valueType: 'binary-ref', binding: 'stored'}}
        ]
      },
      {
        // Needs both packages that Structured Data brings into a generated project.
        id: 'structured', method: 'POST', path: '/structured', auth: 'public',
        body: [
          {kind: 'schema-define', ...schema, text: text('{"type":"object","properties":{"count":{"type":"integer"}}}')},
          {
            kind: 'named-value-set', name: text('doc'), schema,
            value: {
              kind: 'structured-decode', valueType: JSON_VALUE_TYPE_V2, format: 'yaml',
              text: {kind: 'request', valueType: 'string', source: 'body-text'}
            }
          },
          {
            kind: 'respond', format: 'text',
            body: {
              kind: 'yaml-stringify', valueType: 'string',
              value: {kind: 'named-value', valueType: JSON_VALUE_TYPE_V2, name: text('doc')}
            }
          }
        ]
      }
    ]
  };
}
