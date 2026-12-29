import {createHash} from 'node:crypto';
import {mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {crc32, deflateRawSync} from 'node:zlib';
import {afterAll, beforeAll, describe, expect, it} from 'vitest';
import {
  buildCompilerOpcodeRegistry,
  compileToDirectory,
  detectProjectExtensions,
  parseCompilerExtensionManifestJson,
  readSb3Project
} from '../src/compiler/index.js';
import {KVS_PACKAGE_VERSIONS} from '../src/compiler/kvs/lowering.js';
import {PUBLISHED_EXTENSIONS, PUBLISHED_MANIFESTS} from '../src/compiler/manifest/published-extensions.js';
import {STRUCTURED_DATA_PACKAGE_VERSIONS} from '../src/compiler/structured-data/index.js';
import {HTTP} from './structured-data-support.js';

const KVS = 'kubohiroyakvs';
const DATA = 'kubohiroyastructureddata';
const KVS_URL = 'https://cdn.jsdelivr.net/npm/@kubohiroya/turbowarp-kvs@0.7.2/dist/kvs.js';

/** A ZIP with compressed entries, as the editor saves it. */
function zip(files: Record<string, string>, change: {method?: number; size?: number; flags?: number; comment?: string} = {}): Buffer {
  const local: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const data = Buffer.from(text);
    const stored = deflateRawSync(data);
    const file = Buffer.alloc(30);
    file.writeUInt32LE(0x04034b50);
    file.writeUInt16LE(name.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50);
    entry.writeUInt16LE(change.flags ?? 0, 8);
    entry.writeUInt16LE(change.method ?? 8, 10);
    entry.writeUInt32LE(crc32(data), 16);
    entry.writeUInt32LE(stored.length, 20);
    entry.writeUInt32LE(change.size ?? data.length, 24);
    entry.writeUInt16LE(name.length, 28);
    entry.writeUInt32LE(offset, 42);
    local.push(file, Buffer.from(name), stored);
    central.push(entry, Buffer.from(name));
    offset += 30 + name.length + stored.length;
  }
  const directory = Buffer.concat(central);
  const comment = Buffer.from(change.comment ?? '');
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(central.length / 2, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(comment.length, 20);
  return Buffer.concat([...local, directory, end, comment]);
}

function dataUrl(script: string | Uint8Array): string {
  return `data:application/javascript;base64,${Buffer.from(script).toString('base64')}`;
}

/** Answers with a stored value, and has a KVS block in a script that only the browser runs. */
function project(extensionURLs: Record<string, unknown>, onServer = true): object {
  const block = (opcode: string, next: string | null, inputs: object = {}, topLevel = false): object => ({opcode, next, parent: null, inputs, fields: {}, topLevel});
  const get = {NAMESPACE: [1, [10, 'n']], KEY: [1, [10, 'k']]};
  return {
    extensionURLs,
    targets: [
      {
        isStage: true,
        name: 'Stage',
        blocks: {
          hat: block(`${HTTP}whenHttpRequestReceived`, 'answer', {}, true),
          answer: block(`${HTTP}respondWithText`, null, {BODY: onServer ? [3, 'get', [10, '']] : [1, [10, 'x']]}),
          get: block(`${KVS}_getValue`, null, get),
          flag: block('event_whenflagclicked', 'remove', {}, true),
          remove: block(`${KVS}_deleteKey`, null, get)
        }
      }
    ]
  };
}

describe('readSb3Project', () => {
  const files = {'a.svg': '<svg/>', 'project.json': '{"名前":"猫"}'};

  it('reads a compressed project, also behind other files and before a comment', async () => {
    expect(await readSb3Project(zip(files))).toBe(files['project.json']);
    expect(await readSb3Project(zip(files, {comment: 'saved by an editor'}))).toBe(files['project.json']);
  });

  it('reads the committed samples, which are stored without compression', async () => {
    const json = JSON.parse(await readSb3Project(await readFile('samples/message-board.sb3'))) as {extensionURLs: object};
    expect(Object.keys(json.extensionURLs)).toContain(DATA);
  });

  it.each([
    ['another kind of file', Buffer.from('{"targets":[]}'), /not a ZIP archive/u],
    ['an empty file', Buffer.alloc(0), /not a ZIP archive/u],
    ['an archive without a project', zip({'a.svg': ''}), /no project\.json/u],
    ['an encrypted project', zip(files, {flags: 1}), /encrypted/u],
    ['an unknown compression', zip(files, {method: 12}), /compression method/u],
    ['a project larger than it claims', zip(files, {size: 3}), /damaged/u],
    ['a project smaller than it claims', zip(files, {size: 300}), /damaged/u],
    ['an archive cut at the start', zip(files).subarray(20), /damaged/u]
  ])('stops at %s', async (_name, bytes, message) => {
    await expect(readSb3Project(bytes)).rejects.toThrow(message);
  });

  it('stops at a project over the limit without expanding it', async () => {
    await expect(readSb3Project(zip({'project.json': 'x'.repeat(2_000)}), 1_000)).rejects.toThrow(/limit is 1000/u);
  });
});

describe('detectProjectExtensions', () => {
  const versions = async (urls: Record<string, unknown>): Promise<string[]> =>
    (await detectProjectExtensions(project(urls))).lock.extensions.map(({extensionId, packageVersion}) => `${extensionId}@${packageVersion}`);

  it('knows every version that the lowering was checked against, with a manifest that it accepts', () => {
    expect(PUBLISHED_EXTENSIONS.map(({releases}) => releases.map(({version}) => version))).toEqual([
      KVS_PACKAGE_VERSIONS,
      STRUCTURED_DATA_PACKAGE_VERSIONS
    ]);
    for (const {extensionId, releases} of PUBLISHED_EXTENSIONS) {
      for (const {manifest: id} of releases) {
        const manifest = parseCompilerExtensionManifestJson(PUBLISHED_MANIFESTS[id]!);
        expect(manifest.id).toBe(extensionId);
        expect(() => buildCompilerOpcodeRegistry([{manifest, lock: {packageName: '', packageVersion: ''}} as never])).not.toThrow();
      }
    }
  });

  it('records the installed release exactly', async () => {
    const root = 'node_modules/@kubohiroya/turbowarp-structured-data';
    const {version} = JSON.parse(await readFile(`${root}/package.json`, 'utf8')) as {version: string};
    const release = PUBLISHED_EXTENSIONS[1]!.releases.find((item) => item.version === version)!;
    const script = await readFile(`${root}/dist/structured-data.js`);
    expect(release.scripts['structured-data.js']).toBe(createHash('sha256').update(script).digest('hex'));
    expect(PUBLISHED_MANIFESTS[release.manifest]).toBe(await readFile(`${root}/dist/extension-manifest.json`, 'utf8'));
  });

  it('recognizes an embedded script by its bytes, and an address by its version', async () => {
    const kvs = await readFile('samples/dependencies/kvs.js', 'utf8');
    expect(await versions({[KVS]: dataUrl(kvs)})).toEqual([`${KVS}@0.7.3`]);
    expect(await versions({[KVS]: `data:application/javascript,${encodeURIComponent(kvs)}`})).toEqual([`${KVS}@0.7.3`]);
    expect(await versions({[KVS]: KVS_URL})).toEqual([`${KVS}@0.7.2`]);
    expect(await versions({[KVS]: KVS_URL.replace('cdn.jsdelivr.net/npm', 'unpkg.com')})).toEqual([`${KVS}@0.7.2`]);
  });

  it('recognizes an extension that TurboWarp Plus Editor added from its catalog', async () => {
    const script = await readFile('samples/dependencies/kvs.js');
    const saved = (sha256: string): object => ({
      ...project({}),
      turboWarpPlus: {
        schemaVersion: 1,
        extensions: [{id: KVS, source: {type: 'remote-cacheable', url: KVS_URL}, execution: 'unsandboxed', sha256, capabilities: [], dependencies: []}]
      }
    });
    const known = await detectProjectExtensions(saved(createHash('sha256').update(script).digest('hex')));
    expect(known.lock.extensions).toMatchObject([{extensionId: KVS, packageVersion: '0.7.3'}]);
    // The hash decides, not the address.
    const changed = await detectProjectExtensions(saved('0'.repeat(64)));
    expect(changed.unknown.map(({extensionId}) => extensionId)).toEqual([KVS]);
  });

  it.each([
    ['a changed script', dataUrl('// changed')],
    ['a broken data address', 'data:application/javascript,%'],
    ['an unchecked version', KVS_URL.replace('0.7.2', '9.0.0')],
    ['no exact version', KVS_URL.replace('@0.7.2', '')],
    ['a version range', KVS_URL.replace('0.7.2', '0.7')],
    ['another package', KVS_URL.replace('turbowarp-kvs', 'turbowarp-kvs-copy')],
    ['another host', KVS_URL.replace('cdn.jsdelivr.net', 'cdn.jsdelivr.net.example.com')],
    ['another file', KVS_URL.replace('kvs.js', 'other.js')],
    ['no text', 7],
    ['no address', undefined]
  ])('does not guess the version from %s', async (_name, url) => {
    const detected = await detectProjectExtensions(project(url === undefined ? {} : {[KVS]: url}));
    expect(detected.lock.extensions).toEqual([]);
    expect(detected.unknown.map(({extensionId}) => extensionId)).toEqual([KVS]);
  });
});

describe('compiling an SB3 file', () => {
  let directory: string;

  beforeAll(async () => {
    directory = await mkdtemp(join(tmpdir(), 'tw-v2-sb3-'));
  });
  afterAll(() => rm(directory, {recursive: true, force: true}));

  async function compile(name: string, json: object, format: 'turbowarp-json' | 'ir' = 'turbowarp-json') {
    const input = join(directory, `${name}.SB3`);
    await writeFile(input, zip({'project.json': JSON.stringify(json)}));
    return compileToDirectory({input, output: join(directory, name), format, target: 'cloudflare-workers'});
  }

  it('needs no lock file, and reports the versions that it used', async () => {
    const {lock, files} = await compile('known', project({[KVS]: KVS_URL}));
    expect(lock?.extensions).toMatchObject([{extensionId: KVS, packageVersion: '0.7.2'}]);
    expect(files).toContain('migrations/0001_init.sql');
  });

  it('names an unknown version when the server needs its blocks', async () => {
    await expect(compile('unknown', project({[KVS]: KVS_URL.replace('0.7.2', '9.0.0')}))).rejects.toThrow(
      /TW2_EXTENSION_VERSION_UNKNOWN.*version 9\.0\.0/u
    );
  });

  it('accepts an unknown version in a script that only the browser runs', async () => {
    const {lock} = await compile('browser', project({[KVS]: dataUrl('// my own')}, false));
    expect(lock?.extensions).toEqual([]);
  });

  it('is not deploy IR', async () => {
    await expect(compile('ir', {}, 'ir')).rejects.toThrow(/not deploy IR/u);
  });
});
