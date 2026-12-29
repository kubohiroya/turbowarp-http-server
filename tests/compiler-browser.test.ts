import {readFile} from 'node:fs/promises';
import {createContext, runInContext} from 'node:vm';
import {build, type Rollup} from 'vite';
import {beforeAll, describe, expect, it} from 'vitest';
import type * as Compiler from '../src/compiler/compile.js';
import {compileProject, readSb3Project} from '../src/compiler/compile.js';

/** What a page offers, as far as the compiler needs it. Node.js globals such as Buffer are absent. */
const WEB = {atob, Blob, btoa, crypto, DecompressionStream, structuredClone, TextDecoder, TextEncoder, Uint8Array, URL};
const TARGET = {target: 'cloudflare-workers', name: 'my-board'};

let code: string;
let browser: typeof Compiler;
let sb3: Uint8Array;

beforeAll(async () => {
  const output = (await build({
    configFile: false,
    logLevel: 'silent',
    build: {write: false, minify: false, lib: {entry: 'src/compiler/compile.ts', formats: ['iife'], name: 'compiler'}}
  })) as Rollup.RollupOutput[];
  code = output[0]!.output[0].code;
  browser = runInContext(`${code};compiler`, createContext({...WEB})) as typeof Compiler;
  sb3 = await readFile('samples/message-board.sb3');
}, 30_000);

describe('the compiler in a browser', () => {
  it('needs nothing from Node.js', () => {
    expect(code).not.toMatch(/__vite-browser-external|\brequire\(/u);
  });

  it('generates the same files from an SB3 file as in Node.js', async () => {
    const project = JSON.parse(await readSb3Project(sb3)) as unknown;
    const expected = await compileProject(project, TARGET);
    const received = await browser.compileProject(JSON.parse(await browser.readSb3Project(sb3)), TARGET);
    expect(received.ok).toBe(true);
    expect(JSON.parse(JSON.stringify(received))).toEqual(JSON.parse(JSON.stringify(expected)));
  });

  it('points at the block that cannot be converted, without an exception', async () => {
    const project = JSON.parse((await readSb3Project(sb3)).replaceAll('operator_add', 'sensing_mousex')) as unknown;
    const result = await browser.compileProject(project, TARGET);
    expect(result.ok).toBe(false);
    const errors = result.diagnostics.filter(({severity}) => severity === 'error');
    expect(errors.map(({sourceRef}) => sourceRef?.opcode)).toContain('sensing_mousex');
    expect(errors.every(({sourceRef}) => sourceRef !== undefined)).toBe(true);
  });

  it('reports a target that does not exist', async () => {
    const project = JSON.parse(await readSb3Project(sb3)) as unknown;
    const result = await browser.compileProject(project, {target: 'elsewhere'});
    expect(result).toMatchObject({ok: false, diagnostics: [{code: 'TW2_UNKNOWN_TARGET'}]});
  });
});
