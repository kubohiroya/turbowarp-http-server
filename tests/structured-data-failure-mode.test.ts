import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {describe, expect, it} from 'vitest';
import {
  copyJsonToPath,
  insertJsonAtPath,
  jsonTypeAtPath,
  parseDeployIrV2Json,
  parseStructuredDataPath,
  swapJsonAtPath,
  type JsonValue
} from '../src/compiler/index.js';
import {loadGeneratedCore} from './conformance/harness.js';
import {
  HTTP,
  MANIFEST_LOCK_0_18,
  SD,
  block,
  browserUtility,
  compileProject,
  createBrowserStructuredData,
  query,
  reporter,
  requestBody,
  respondText,
  runProject,
  serverRequest,
  type InputSpec,
  type ReporterSpec,
  type ServerOutcome,
  type ServerRequest,
  type StatementSpec
} from './structured-data-support.js';

/**
 * Structured Data 0.18.0: the blocks that edit arrays, and what a failed block does. Every project
 * runs on the published browser extension, through the methods its blocks call, and on the server.
 */

const run = (statements: StatementSpec[], request?: ServerRequest) =>
  runProject(statements, request, undefined, MANIFEST_LOCK_0_18);
const sd = (opcode: string, inputs: Record<string, InputSpec> = {}, onError?: string): ReporterSpec & StatementSpec => ({
  opcode: `${SD}${opcode}`,
  inputs,
  ...(onError === undefined ? {} : {onError})
});
const parse = (name: InputSpec, text: InputSpec, onError?: string) => sd('parseJson', {NAME: name, TEXT: text}, onError);
const note = (name: InputSpec) => block(`${HTTP}setHandlerVariable`, {NAME: name, VALUE: '1'});
/** Responds with the named value and every note, so both sides show what ran. */
const respondNotes = respondText(reporter(`${HTTP}listHandlerVariables`));
const show = (name = 'doc') => note(sd('toJson', {NAME: name}));

/** Runs the project with the browser extension, as the VM does: inputs first, then the block. */
async function runBrowser(statements: readonly StatementSpec[], request: ServerRequest = {}): Promise<ServerOutcome> {
  let stopped = false;
  const extension = (await createBrowserStructuredData({
    sequencer: {
      retireThread() {
        stopped = true;
      }
    }
  })) as unknown as Record<string, (args: Record<string, unknown>, util: unknown) => unknown>;
  const target = {};
  const thread = {};
  const notes = new Set<string>();
  let response: string | undefined;

  const call = (spec: ReporterSpec, args: Record<string, unknown>, frame: object) =>
    extension[`runBlock_${spec.opcode.slice(SD.length)}`]!({...args, ON_ERROR: spec.onError ?? 'continue'}, frame);
  const value = (spec: InputSpec): unknown => {
    if (typeof spec !== 'object') return String(spec);
    const args = inputs(spec);
    if (stopped) return '';
    if (spec.opcode === `${HTTP}queryParameter`) return request.query?.[String(args.NAME)] ?? '';
    if (spec.opcode === `${HTTP}currentRequestBody`) return request.body ?? '';
    if (spec.opcode === `${HTTP}listHandlerVariables`) return [...notes].join(',');
    return call(spec, args, browserUtility(target, thread));
  };
  const inputs = (spec: ReporterSpec) =>
    Object.fromEntries(Object.entries(spec.inputs ?? {}).map(([name, input]) => [name, stopped ? '' : value(input)]));
  const script = (specs: readonly StatementSpec[]) => {
    for (const spec of specs) {
      const args = inputs(spec);
      if (stopped) return;
      if (spec.opcode === `${HTTP}setHandlerVariable`) notes.add(String(args.NAME));
      else if (spec.opcode === `${HTTP}respondWithText`) response = String(args.BODY);
      else if (spec.substack === undefined) call(spec, args, browserUtility(target, thread));
      else {
        let entered = true;
        const frame = {...browserUtility(target, thread), startBranch: () => {entered = true;}};
        while (entered && !stopped) {
          entered = false;
          call(spec, args, frame);
          if (entered) script(spec.substack);
        }
      }
      if (stopped) return;
    }
  };
  script(statements);
  if (stopped) return {error: /^[A-Z_]+/u.exec(String(extension.lastError!({}, {})))![0]};
  return {value: response!};
}

const doc = '{"list":[1,2,3],"object":{"b":2},"text":"t","none":null}';
const start = parse('doc', doc);
const deep = (levels: number) => `${'['.repeat(levels)}${']'.repeat(levels)}`;
const EMPTY = '{"list":[1,2,3],"none":null,"object":{"b":2},"text":"t"}';

const cases: Array<[label: string, statements: StatementSpec[], expected: ServerOutcome, request?: ServerRequest]> = [
  // The array blocks.
  ['append', [start, sd('appendJson', {NAME: 'doc', PATH: '$.list', VALUE: '[4]'}), respondText(sd('getJsonAtPath', {NAME: 'doc', PATH: '$.list'}))], {value: '[1,2,3,[4]]'}],
  ['insert at the start, in the middle, and at the end', [parse('doc', '[1,2]'), ...['0', '1', '4'].map((INDEX) => sd('insertJson', {NAME: 'doc', PATH: '$', INDEX, VALUE: '"x"'})), respondText(sd('toJson', {NAME: 'doc'}))], {value: '["x","x",1,2,"x"]'}],
  ['swap', [start, sd('swapItems', {NAME: 'doc', PATH: '$.list', A: 0, B: 2}), respondText(sd('getJsonAtPath', {NAME: 'doc', PATH: '$.list'}))], {value: '[3,2,1]'}],
  ['copy between two values, and to a new key', [start, parse('to', '{}'), sd('copyAtPath', {FROM: 'doc', SOURCE: '$.object', NAME: 'to', PATH: '$.new'}), respondText(sd('toJson', {NAME: 'to'}))], {value: '{"new":{"b":2}}'}],
  ['copy a value into itself', [parse('doc', '{"a":1}'), sd('copyAtPath', {FROM: 'doc', SOURCE: '$', NAME: 'doc', PATH: '$.a'}), respondText(sd('toJson', {NAME: 'doc'}))], {value: '{"a":{"a":1}}'}],
  ...Object.entries({'$': 'object', '$.list': 'array', '$.list[0]': 'number', '$.text': 'string', '$.none': 'null'}).map(
    ([PATH, value]): [string, StatementSpec[], ServerOutcome] => [`type of ${PATH}`, [start, respondText(sd('typeAtPath', {NAME: 'doc', PATH}))], {value}]
  ),
  // Indexes that are only known at run time. Each one that fails stops the script.
  ...(
    [['1', '[0,"x",1]'], [' 2 ', '[0,1,"x"]'], ['0x1', '[0,"x",1]'], ['-0', '["x",0,1]'], ['3', undefined], ['-1', undefined], ['1.5', undefined], ['', undefined], ['x', undefined]] as const
  ).map(([at, value]): [string, StatementSpec[], ServerOutcome, ServerRequest] => [
    `insert at ${JSON.stringify(at)}`,
    [parse('doc', '[0,1]'), sd('insertJson', {NAME: 'doc', PATH: '$', INDEX: query('at'), VALUE: '"x"'}, 'stop'), respondText(sd('toJson', {NAME: 'doc'}))],
    value === undefined ? {error: 'INDEX_OUT_OF_RANGE'} : {value},
    {query: {at}}
  ]),
  // The order of errors.
  ['append: an invalid VALUE beats a missing name', [sd('appendJson', {NAME: 'none', PATH: '$', VALUE: requestBody}, 'stop'), respondNotes], {error: 'INVALID_JSON'}, {body: '{'}],
  ['append: VALUE has the codec limits', [start, sd('appendJson', {NAME: 'doc', PATH: '$.list', VALUE: requestBody}, 'stop'), respondNotes], {error: 'PARSE_LIMIT_EXCEEDED'}, {body: deep(66)}],
  ['append: the result has the codec limits', [start, sd('appendJson', {NAME: 'doc', PATH: '$.list', VALUE: requestBody}, 'stop'), respondNotes], {error: 'PARSE_LIMIT_EXCEEDED'}, {body: deep(64)}],
  ['append: not an array', [start, sd('appendJson', {NAME: 'doc', PATH: '$.object', VALUE: '1'}, 'stop'), respondNotes], {error: 'TYPE_MISMATCH'}],
  ['copy: the source beats a blank name', [start, sd('copyAtPath', {FROM: 'doc', SOURCE: '$.x', NAME: query('name'), PATH: '$'}, 'stop'), respondNotes], {error: 'PATH_NOT_FOUND'}, {query: {name: ''}}],
  ['copy: a blank name beats a missing value', [start, sd('copyAtPath', {FROM: 'doc', SOURCE: '$', NAME: query('name'), PATH: '$'}, 'stop'), respondNotes], {error: 'INVALID_NAME'}, {query: {name: ''}}],
  ['swap: an item with itself changes nothing, past the limits too', [parse('doc', '[0]'), sd('setJsonAtPath', {NAME: 'doc', PATH: '$[0]', VALUE: requestBody}), sd('swapItems', {NAME: 'doc', PATH: '$', A: 0, B: 0}, 'stop'), respondText(sd('lengthAtPath', {NAME: 'doc', PATH: '$'}))], {value: '1'}, {body: deep(100)}],
  ['swap: past the end', [start, sd('swapItems', {NAME: 'doc', PATH: '$.list', A: 0, B: 3}, 'stop'), respondNotes], {error: 'INDEX_OUT_OF_RANGE'}],
  // A block without the setting, or with "continue", is skipped.
  ...([undefined, 'continue', 'other'] as const).map(
    (mode): [string, StatementSpec[], ServerOutcome, ServerRequest] => [
      `${mode ?? 'no setting'}: failed commands are skipped and change nothing`,
      [
        start,
        parse('doc', requestBody, mode),
        parse(query('blank'), '1', mode),
        sd('setJsonAtPath', {NAME: 'doc', PATH: '$.list[9]', VALUE: '0'}, mode),
        sd('deleteAtPath', {NAME: 'doc', PATH: '$.x'}, mode),
        sd('deleteStructuredData', {NAME: 'none'}, mode),
        sd('appendJson', {NAME: 'doc', PATH: '$.text', VALUE: '0'}, mode),
        sd('insertJson', {NAME: 'doc', PATH: '$.list', INDEX: 9, VALUE: '0'}, mode),
        sd('swapItems', {NAME: 'doc', PATH: '$.list', A: 0, B: 9}, mode),
        sd('copyAtPath', {FROM: 'none', SOURCE: '$', NAME: 'doc', PATH: '$'}, mode),
        note('after'),
        show(),
        respondNotes
      ],
      {value: `after,${EMPTY}`},
      {body: '{'}
    ]
  ),
  ...['getJsonAtPath', 'getTextAtPath', 'lengthAtPath', 'keysAtPath', 'typeAtPath'].map(
    (opcode): [string, StatementSpec[], ServerOutcome] => [`continue: ${opcode} reports empty text`, [start, respondText(sd(opcode, {NAME: 'doc', PATH: '$.x'}))], {value: ''}]
  ),
  ['continue: toJson reports empty text', [respondText(sd('toJson', {NAME: 'none'}))], {value: ''}],
  ['continue: a boolean reports false', [start, note(sd('hasPath', {NAME: 'none', PATH: '$'})), respondNotes], {value: 'false'}],
  ['continue: has data with a blank name', [note(sd('hasStructuredData', {NAME: query('blank')})), respondNotes], {value: 'false'}],
  ['continue: the empty text goes into the block around it', [start, sd('setJsonAtPath', {NAME: 'doc', PATH: '$.text', VALUE: sd('toJson', {NAME: 'none'})}, 'stop'), respondNotes], {error: 'INVALID_JSON'}],
  // "stop" ends the script, whatever is around the block.
  ['stop: a command', [parse('doc', requestBody, 'stop'), respondNotes], {error: 'INVALID_JSON'}, {body: '{'}],
  ['stop: a reporter', [respondText(sd('toJson', {NAME: 'none'}, 'stop'))], {error: 'DATA_NOT_FOUND'}],
  ['stop: an input of a block that continues', [start, parse('doc', sd('getTextAtPath', {NAME: 'doc', PATH: '$.x'}, 'stop')), respondNotes], {error: 'PATH_NOT_FOUND'}],
  ['stop: an input deeper inside', [start, parse(sd('getTextAtPath', {NAME: sd('getTextAtPath', {NAME: 'doc', PATH: '$.x'}, 'stop'), PATH: '$'}), '1'), respondNotes], {error: 'PATH_NOT_FOUND'}],
  ['stop: an input after one that makes the block fail', [start, sd('insertJson', {NAME: 'doc', PATH: '$.list', VALUE: requestBody, INDEX: sd('lengthAtPath', {NAME: 'doc', PATH: '$'}, 'stop')}), respondNotes], {error: 'TYPE_MISMATCH'}, {body: '{'}],
  ['a saved value that looks like a setting is only data', [start, sd('setJsonAtPath', {NAME: 'none', PATH: '$', VALUE: '{"kind":"structured-attempt","onFailure":"stop"}'}), show(), respondNotes], {value: EMPTY}],
  // Loops.
  ['continue: a loop that cannot start is skipped', [start, {...sd('forEachAtPath', {NAME: 'doc', PATH: '$.text', MAX: 9}), substack: [note('body')]}, {...sd('forEachAtPath', {NAME: 'doc', PATH: '$.list', MAX: 2}), substack: [note('body')]}, note('after'), respondNotes], {value: 'after'}],
  ['stop: a loop past its maximum', [start, {...sd('forEachAtPath', {NAME: 'doc', PATH: '$.list', MAX: 2}, 'stop'), substack: [note('body')]}, respondNotes], {error: 'ITERATION_LIMIT_EXCEEDED'}],
  ['a loop goes on after a failure in its body', [start, {...sd('forEachAtPath', {NAME: 'doc', PATH: '$.list', MAX: 3}, 'stop'), substack: [sd('deleteAtPath', {NAME: 'doc', PATH: '$.x'}), note(sd('currentTextAtPath', {PATH: '$.x'})), note(sd('currentValueJson'))]}, respondNotes], {value: ',1,2,3'}],
  ['stop: in the body of a loop that continues', [start, {...sd('forEachAtPath', {NAME: 'doc', PATH: '$.list', MAX: 3}), substack: [sd('deleteAtPath', {NAME: 'doc', PATH: '$.x'}, 'stop')]}, respondNotes], {error: 'PATH_NOT_FOUND'}]
];

describe('Structured Data 0.18.0 against the published browser extension', () => {
  it.each(cases)('%s', async (_label, statements, expected, request) => {
    expect(await runBrowser(statements, request), 'browser').toEqual(expected);
    expect(await run(statements, request), 'server').toEqual(expected);
  });

  it('runs the recorded collection-parity fixture', async () => {
    const text = await readFile('tests/fixtures/structured-data/collection-parity.json', 'utf8');
    const source = JSON.parse(await readFile('tests/fixtures/structured-data/collection-parity.source.json', 'utf8')) as {sha256: string};
    expect(createHash('sha256').update(text).digest('hex')).toBe(source.sha256);
    const fixture = JSON.parse(text) as {
      initial: Record<string, unknown>;
      steps: Array<{operation: string; args: Record<string, string | number>; value?: unknown; result?: string; error?: string}>;
    };
    const before = Object.entries(fixture.initial).map(([name, value]) => parse(name, JSON.stringify(value)));
    for (const {operation, args, value, result, error} of fixture.steps) {
      const step = sd(operation.slice('structuredData.'.length), args, 'stop');
      const reads = operation === 'structuredData.typeAtPath';
      const outcome = await run(reads ? [...before, respondText(step)] : [...before, step, respondText(sd('toJson', {NAME: 'data'}))]);
      expect(outcome, operation).toEqual(error === undefined ? {value: reads ? result : JSON.stringify(value)} : {error});
      if (!reads && error === undefined) before.push(step);
    }
  });
});

describe('Structured Data 0.18.0 in the compiler', () => {
  it('stops a failure that a literal already shows, whatever the setting says', async () => {
    const codes = async (statement: StatementSpec) =>
      (await compileProject([start, statement, respondNotes], undefined, MANIFEST_LOCK_0_18)).codes;
    for (const INDEX of ['-1', '1.5', '', 'x']) {
      expect(await codes(sd('insertJson', {NAME: 'doc', PATH: '$', INDEX, VALUE: '1'})), INDEX).toEqual(['TW2_STRUCTURED_INVALID_INDEX']);
    }
    expect(await codes(sd('swapItems', {NAME: 'doc', PATH: '$', A: -1, B: -1}))).toHaveLength(2);
    expect(await codes(sd('appendJson', {NAME: 'doc', PATH: '$', VALUE: '{'}))).toEqual(['TW2_STRUCTURED_INVALID_LITERAL']);
    expect(await codes(sd('copyAtPath', {FROM: ' ', SOURCE: '$', NAME: 'doc', PATH: '$'}))).toEqual(['TW2_STRUCTURED_INVALID_NAME']);
    expect(await codes(sd('copyAtPath', {FROM: 'doc', SOURCE: 'x', NAME: 'doc', PATH: '$'}))).toEqual(['TW2_STRUCTURED_INVALID_PATH']);
  });

  it('has no server for the last error', async () => {
    const {codes} = await compileProject([respondText(sd('lastError'))], undefined, MANIFEST_LOCK_0_18);
    expect(codes).toEqual(['TW2_UNSUPPORTED_OPERATION']);
  });

  it('keeps the setting out of versions without it', async () => {
    const statements = [start, sd('deleteAtPath', {NAME: 'doc', PATH: '$.x'}, 'continue'), respondNotes];
    expect(await runProject(statements)).toEqual({error: 'PATH_NOT_FOUND'});
    expect(JSON.stringify((await compileProject(statements)).ir)).not.toMatch(/onFailure|structured-attempt/u);
  });

  it('writes IR that reads back, and refuses a wrong setting', async () => {
    const loop = {...sd('forEachAtPath', {NAME: 'doc', PATH: '$.list', MAX: 3}), substack: [note(sd('currentTextAtPath', {PATH: '$'}))]};
    const {ir, codes} = await compileProject(
      [
        start, loop,
        sd('appendJson', {NAME: 'doc', PATH: '$.list', VALUE: '1'}),
        sd('insertJson', {NAME: 'doc', PATH: '$.list', INDEX: 0, VALUE: '1'}, 'stop'),
        sd('swapItems', {NAME: 'doc', PATH: '$.list', A: 0, B: 1}),
        sd('copyAtPath', {FROM: 'doc', SOURCE: '$', NAME: 'doc', PATH: '$'}),
        note(sd('typeAtPath', {NAME: 'doc', PATH: '$'})), note(sd('lengthAtPath', {NAME: 'doc', PATH: '$.list'})),
        note(sd('hasPath', {NAME: 'doc', PATH: '$'})), sd('deleteStructuredData', {NAME: 'doc'}), respondText(sd('toJson', {NAME: 'doc'}))
      ],
      undefined,
      MANIFEST_LOCK_0_18
    );
    expect(codes).toEqual([]);
    const text = JSON.stringify(ir);
    expect(parseDeployIrV2Json(text)).toEqual(ir);
    expect(() => parseDeployIrV2Json(text.replace('"onFailure":"stop"', '"onFailure":"retry"'))).toThrow('must be continue or stop');
    const core = await loadGeneratedCore(ir);
    expect(await core.request(serverRequest())).toMatchObject({status: 200, bodyText: ''});
  });
});

describe('Structured Data array edits', () => {
  it('leave the value they are given unchanged', () => {
    const root: JsonValue = {list: [1, 2, 3]};
    const path = parseStructuredDataPath('$.list');
    expect(insertJsonAtPath(root, path, 4)).toEqual({list: [1, 2, 3, 4]});
    expect(insertJsonAtPath(root, path, 4, {value: '1'})).toEqual({list: [1, 4, 2, 3]});
    expect(swapJsonAtPath(root, path, 0, '2')).toEqual({list: [3, 2, 1]});
    expect(swapJsonAtPath(root, path, 1, 1)).toBe(root);
    expect(copyJsonToPath(root, path, null)).toEqual({list: null});
    expect(jsonTypeAtPath(root, path)).toBe('array');
    expect(root).toEqual({list: [1, 2, 3]});
    expect(() => insertJsonAtPath(root, path, 4, {value: true})).toThrow(expect.objectContaining({code: 'INDEX_OUT_OF_RANGE'}));
    expect(() => swapJsonAtPath([], [], 0, 0)).toThrow(expect.objectContaining({code: 'INDEX_OUT_OF_RANGE'}));
    const full = Array<number>(49_999).fill(0);
    expect(() => insertJsonAtPath(full, [], 0)).toThrow(expect.objectContaining({code: 'PARSE_LIMIT_EXCEEDED'}));
  });
});
