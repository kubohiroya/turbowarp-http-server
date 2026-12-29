import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {describe, expect, it} from 'vitest';
import {
  compileDeployIrV2,
  compileTurboWarpProjectV2,
  generateHonoCore,
  parseDeployIrV2Json,
  validateDeployIrV2Subset
} from '../src/compiler/index.js';
import {loadGeneratedCore} from './conformance/harness.js';
import {
  HTTP,
  MANIFEST_LOCK_0_18,
  block,
  compileProject,
  lockedRegistry,
  query,
  reporter,
  requestBody,
  respondText,
  runBrowser,
  runProject,
  sd,
  serverRequest,
  turboWarpProject,
  type InputSpec,
  type ServerOutcome,
  type ServerRequest,
  type StatementSpec
} from './structured-data-support.js';

/**
 * The YAML and schema blocks. Every project runs on the published browser extension, through the
 * methods its blocks call, and on the server.
 */

type Case = [label: string, statements: StatementSpec[], expected: ServerOutcome, request?: ServerRequest];

const run = (statements: StatementSpec[], request?: ServerRequest) =>
  runProject(statements, request, undefined, MANIFEST_LOCK_0_18);
const compile = (statements: StatementSpec[]) => compileProject(statements, undefined, MANIFEST_LOCK_0_18);
const note = (name: InputSpec) => block(`${HTTP}setHandlerVariable`, {NAME: name, VALUE: '1'});
const notes = respondText(reporter(`${HTTP}listHandlerVariables`));
const json = (NAME: InputSpec = 'doc') => sd('toJson', {NAME});
const yaml = (NAME: InputSpec = 'doc') => sd('toYaml', {NAME}, 'stop');
const parseJson = (TEXT: InputSpec, onError = 'stop') => sd('parseJson', {NAME: 'doc', TEXT}, onError);
const parseYaml = (TEXT: InputSpec, onError = 'stop') => sd('parseYaml', {NAME: 'doc', TEXT}, onError);
const S = {SCHEMA_ID: 'person', VERSION: '1.0.0'};
const PERSON = '{"type":"object","properties":{"name":{"type":"string"},"age":{"type":"integer"}},"required":["name"],"additionalProperties":false}';
const define = (TEXT: InputSpec = PERSON, reference: Record<string, InputSpec> = S) => sd('defineSchema', {...reference, TEXT}, 'stop');
const bind = (TEXT: InputSpec, onError = 'stop', inputs: Record<string, InputSpec> = {}) =>
  sd('parseJsonWithSchema', {NAME: 'doc', TEXT, ...S, ...inputs}, onError);
const bindYaml = (TEXT: InputSpec, onError = 'stop') => sd('parseYamlWithSchema', {NAME: 'doc', TEXT, ...S}, onError);
const schemaOf = (NAME: InputSpec = 'doc') => sd('schemaOf', {NAME}, 'stop');
const begin = (EXTRA: InputSpec = 'reject') => sd('beginSchema', {...S, EXTRA}, 'stop');
const property = (PROPERTY: InputSpec, TYPE: InputSpec, REQUIRED: InputSpec = 'required') =>
  sd('addSchemaProperty', {PROPERTY, TYPE, REQUIRED}, 'stop');
const commit = sd('commitSchema', {}, 'stop');
const hasSchema = (inputs: Record<string, InputSpec> = S, onError = 'stop') => sd('hasSchema', inputs, onError);
const failed = (error: string): ServerOutcome => ({error});
/** Reads the text from the request body, so that both sides meet it at run time. */
const reads = (label: string, text: string, expected: ServerOutcome): Case =>
  [label, [parseYaml(requestBody), respondText(json())], expected, {body: text}];
/** Writes the parsed JSON body as YAML. */
const writes = (label: string, text: string, value: string): Case =>
  [label, [parseJson(requestBody), respondText(yaml())], {value}, {body: text}];
const nest = (levels: number) => `${'['.repeat(levels)}${']'.repeat(levels)}`;

const yamlCases: Case[] = [
  reads('reads maps and sequences', 'b: 1\na:\n  - x\n  - {y: true}\n', {value: '{"a":["x",{"y":true}],"b":1}'}),
  reads('reads core schema scalars', '[~, null, yes, 0x10, 0o7, 1e3, -0, .5, 2001-01-01, "1"]', {value: '[null,null,"yes",16,7,1000,0,0.5,"2001-01-01","1"]'}),
  reads('reads empty text as null', '', {value: 'null'}),
  reads('reads block scalars and a leading comment', '# note\na: |\n  x\n  y\nb: >-\n  p\n  q\n', {value: '{"a":"x\\ny\\n","b":"p q"}'}),
  reads('keeps "__proto__" as a key', '__proto__: {x: 1}', {value: '{"__proto__":{"x":1}}'}),
  reads('refuses a syntax error', 'a: [1', failed('INVALID_YAML')),
  reads('refuses an alias', 'a: &x 1\nb: *x', failed('INVALID_YAML')),
  reads('refuses a merge of an alias', 'a: &x {k: 1}\nb: {<<: *x}', failed('INVALID_YAML')),
  reads('refuses a duplicate key', 'a: 1\na: 2', failed('INVALID_YAML')),
  reads('refuses a key that is not text', '1: a', failed('INVALID_YAML')),
  reads('refuses .inf', 'a: .inf', failed('INVALID_YAML')),
  reads('refuses .nan', 'a: .nan', failed('INVALID_YAML')),
  reads('refuses an unknown tag', 'a: !x 1', failed('INVALID_YAML')),
  reads('refuses a second document', 'a: 1\n---\nb: 2', failed('INVALID_YAML')),
  reads('reads 65 levels', nest(65), {value: nest(65)}),
  reads('refuses 66 levels', nest(66), failed('PARSE_LIMIT_EXCEEDED')),
  // The YAML parser gives up by itself here, before the limit is checked.
  reads('refuses 5,000 levels', nest(5000), failed('INVALID_YAML')),
  reads('refuses 50,001 values', `[${Array(50_000).fill('0').join(',')}]`, failed('PARSE_LIMIT_EXCEEDED')),
  reads('reads exactly 256 KiB', `"${'あ'.repeat(87380)}aa"`, {value: `"${'あ'.repeat(87380)}aa"`}),
  reads('refuses one byte more', `"${'あ'.repeat(87380)}aaa"`, failed('PARSE_LIMIT_EXCEEDED')),
  ['an invalid text beats a blank name', [sd('parseYaml', {NAME: query('none'), TEXT: requestBody}, 'stop'), notes], failed('INVALID_YAML'), {body: '['}],
  ['a valid text with a blank name', [sd('parseYaml', {NAME: query('none'), TEXT: requestBody}, 'stop'), notes], failed('INVALID_NAME'), {body: '[]'}],
  ['continue: a failed parse keeps the old value', [parseYaml('a: 1'), parseYaml(requestBody, 'continue'), respondText(json())], {value: '{"a":1}'}, {body: '['}],
  writes('writes nested values with sorted keys', '{"b":[1,[2],{"c":null}],"a":{"é":true,"z":"x: y"}}', 'a:\n  z: "x: y"\n  "é": true\nb:\n  - 1\n  -\n    - 2\n  -\n    c: null'),
  writes('writes empty containers', '{"a":{},"b":[]}', 'a:\n  {}\nb:\n  []'),
  writes('writes text that looks like another type', '["true","1","null","",":","a\\nb"]', '- "true"\n- "1"\n- "null"\n- ""\n- ":"\n- "a\\nb"'),
  writes('writes keys that need quotes', '{"":1,"a b":2,"1":3,"__proto__":4}', '"": 1\n"1": 3\n__proto__: 4\n"a b": 2'),
  writes('writes numbers', '[-0,1e21,0.1,5e-324]', '- 0\n- 1e+21\n- 0.1\n- 5e-324'),
  writes('writes a scalar', '"t"', '"t"'),
  ['writes a value past the parse limits', [parseJson('[0]'), sd('setJsonAtPath', {NAME: 'doc', PATH: '$[0]', VALUE: requestBody}, 'stop'), respondText(yaml())], {value: `${Array.from({length: 70}, (_, level) => `${'  '.repeat(level)}-`).join('\n')}\n${'  '.repeat(70)}[]`}, {body: nest(70)}],
  ['to YAML: a missing value', [respondText(yaml('none'))], failed('DATA_NOT_FOUND')],
  ['to YAML: a blank name', [respondText(yaml(query('none')))], failed('INVALID_NAME')],
  ['to YAML: continue reports empty text', [respondText(sd('toYaml', {NAME: 'none'}))], {value: ''}]
];

const schemaCases: Case[] = [
  // Binding a value to a schema.
  ['binds a value that matches', [define(), bind(requestBody), note(schemaOf()), note(json()), notes], {value: '{"id":"person","version":"1.0.0"},{"age":3,"name":"Ada"}'}, {body: '{"name":"Ada","age":3}'}],
  ['binds YAML that matches', [define(), bindYaml(requestBody), respondText(json())], {value: '{"name":"Ada"}'}, {body: 'name: Ada'}],
  ['refuses a value that does not match', [define(), bind(requestBody), notes], failed('SCHEMA_VALIDATION_FAILED'), {body: '{"name":1}'}],
  ['refuses YAML that does not match', [define(), bindYaml(requestBody), notes], failed('SCHEMA_VALIDATION_FAILED'), {body: 'age: 1'}],
  ['continue: a refused value leaves the old one and its schema', [define(), bind('{"name":"Ada"}'), bind(requestBody, 'continue'), note(json()), note(schemaOf()), notes], {value: '{"name":"Ada"},{"id":"person","version":"1.0.0"}'}, {body: '{}'}],
  // The order of errors: the reference, the schema, the name, the text, and then the match.
  ['an invalid reference comes first', [bind(requestBody, 'stop', {SCHEMA_ID: query('none'), NAME: query('none')}), notes], failed('INVALID_SCHEMA'), {body: '{'}],
  ['a missing schema beats a blank name', [bind(requestBody, 'stop', {NAME: query('none')}), notes], failed('SCHEMA_NOT_FOUND'), {body: '{'}],
  ['a blank name beats an invalid text', [define(), bind(requestBody, 'stop', {NAME: query('none')}), notes], failed('INVALID_NAME'), {body: '{'}],
  ['an invalid text beats the match', [define(), bind(requestBody), notes], failed('INVALID_JSON'), {body: '{'}],
  ['an invalid YAML text beats the match', [define(), bindYaml(requestBody), notes], failed('INVALID_YAML'), {body: '['}],
  // Updating a bound value.
  ['an update that matches', [define(), bind('{"name":"Ada"}'), sd('setJsonAtPath', {NAME: 'doc', PATH: '$.age', VALUE: '3'}, 'stop'), note(json()), note(schemaOf()), notes], {value: '{"age":3,"name":"Ada"},{"id":"person","version":"1.0.0"}'}],
  ...(
    [
      ['setJsonAtPath', {PATH: '$.name', VALUE: '1'}],
      ['setJsonAtPath', {PATH: '$.extra', VALUE: '1'}],
      ['deleteAtPath', {PATH: '$.name'}],
      ['copyAtPath', {FROM: 'doc', SOURCE: '$', PATH: '$.name'}]
    ] as const
  ).flatMap(([opcode, inputs]): Case[] => [
    [`${opcode} ${JSON.stringify(inputs)} is checked`, [define(), bind('{"name":"Ada"}'), sd(opcode, {NAME: 'doc', ...inputs}, 'stop'), notes], failed('SCHEMA_VALIDATION_FAILED')],
    [`${opcode} ${JSON.stringify(inputs)} changes nothing when refused`, [define(), bind('{"name":"Ada"}'), sd(opcode, {NAME: 'doc', ...inputs}), respondText(json())], {value: '{"name":"Ada"}'}]
  ]),
  ...(
    [
      ['appendJson', {VALUE: '"x"'}, failed('SCHEMA_VALIDATION_FAILED')],
      ['insertJson', {INDEX: 0, VALUE: '3'}, failed('SCHEMA_VALIDATION_FAILED')],
      ['swapItems', {A: 0, B: 1}, {value: '[2,1]'}]
    ] as const
  ).map(([opcode, inputs, expected]): Case => [
    `${opcode} on a bound array`,
    [define('{"type":"array","items":{"type":"number"},"maxItems":2}'), bind('[1,2]'), sd(opcode, {NAME: 'doc', PATH: '$', ...inputs}, 'stop'), respondText(json())],
    expected
  ]),
  ['the limits of an edit beat the match', [define('{"type":"array","maxItems":1}'), bind('[1]'), sd('appendJson', {NAME: 'doc', PATH: '$', VALUE: requestBody}, 'stop'), notes], failed('PARSE_LIMIT_EXCEEDED'), {body: nest(65)}],
  ['a plain parse drops the schema', [define(), bind('{"name":"Ada"}'), parseJson('[1]'), sd('setJsonAtPath', {NAME: 'doc', PATH: '$[0]', VALUE: '"x"'}, 'stop'), note(schemaOf()), note(json()), notes], {value: '{},["x"]'}],
  ['a value copied to another name takes no schema with it', [define(), bind('{"name":"Ada"}'), sd('parseJson', {NAME: 'to', TEXT: '{}'}), sd('copyAtPath', {FROM: 'doc', SOURCE: '$', NAME: 'to', PATH: '$'}, 'stop'), respondText(schemaOf('to'))], {value: '{}'}],
  ['an update after the schema is deleted', [define(), bind('{"name":"Ada"}'), sd('deleteSchema', S, 'stop'), note(schemaOf()), sd('setJsonAtPath', {NAME: 'doc', PATH: '$.name', VALUE: '"B"'}, 'stop'), notes], failed('SCHEMA_NOT_FOUND')],
  ['an update after the schema is replaced', [define(), bind('{"name":"Ada"}'), define('{"type":"array"}'), sd('setJsonAtPath', {NAME: 'doc', PATH: '$.name', VALUE: '"B"'}, 'stop'), notes], failed('SCHEMA_VALIDATION_FAILED')],
  ['swapping an item with itself is no update', [define('{"type":"array"}'), bind('[1,2]'), sd('deleteSchema', S, 'stop'), sd('swapItems', {NAME: 'doc', PATH: '$', A: 1, B: 1}, 'stop'), respondText(json())], {value: '[1,2]'}],
  ['setting an equal scalar is an update', [define('{"type":"number"}'), bind('1'), sd('deleteSchema', S, 'stop'), sd('setJsonAtPath', {NAME: 'doc', PATH: '$', VALUE: '1'}, 'stop'), notes], failed('SCHEMA_NOT_FOUND')],
  // The registry.
  ['has schema', [note(hasSchema()), define(), note(sd('hasSchema', {SCHEMA_ID: ' person ', VERSION: ' 1.0.0 '}, 'stop')), notes], {value: 'false,true'}],
  ['versions are separate', [define(), respondText(hasSchema({SCHEMA_ID: 'person', VERSION: '1.0.1'}))], {value: 'false'}],
  ['delete schema', [define(), sd('deleteSchema', S, 'stop'), respondText(hasSchema())], {value: 'false'}],
  ['delete a missing schema', [sd('deleteSchema', S, 'stop'), notes], failed('SCHEMA_NOT_FOUND')],
  ['continue: has schema with an invalid reference is false', [respondText(hasSchema({SCHEMA_ID: query('none'), VERSION: '1.0.0'}, 'continue'))], {value: 'false'}],
  ...['1.0', '01.0.0', '1.0.0-01', '1.0.0+', 'v1.0.0', ''].map((version): Case => [
    `version ${JSON.stringify(version)} is invalid`, [respondText(hasSchema({SCHEMA_ID: 'person', VERSION: query('v')}))], failed('INVALID_SCHEMA'), {query: {v: version}}
  ]),
  ...['1.0.0-rc.1+build.5', '0.0.0', '1.0.0-0a'].map((version): Case => [
    `version ${JSON.stringify(version)} is valid`, [respondText(hasSchema({SCHEMA_ID: 'person', VERSION: query('v')}))], {value: 'false'}, {query: {v: version}}
  ]),
  ...['Person', '1a', 'a_b', '', 'a'.repeat(129)].map((id): Case => [
    `id ${id.slice(0, 9)} (${id.length}) is invalid`, [respondText(hasSchema({SCHEMA_ID: query('id'), VERSION: '1.0.0'}))], failed('INVALID_SCHEMA'), {query: {id}}
  ]),
  // Defining from text.
  ...['{', '[]', '1', '{"type":"text"}', '{"required":[1]}', '{"minimum":1e999}', '{"additionalProperties":{}}', '{"minimum":2,"maximum":1}', '{"properties":{"a":1}}', '{"x-function":[]}'].map((text): Case => [
    `refuses the schema ${text}`, [define(requestBody), notes], failed('INVALID_SCHEMA'), {body: text}
  ]),
  ['a schema may be deeper than a parsed value', [define(requestBody), respondText(hasSchema())], {value: 'true'}, {body: `{"const":${nest(100)}}`}],
  ['continue: a refused definition keeps the old one', [define(), sd('defineSchema', {...S, TEXT: requestBody}), bind('{"name":"Ada"}'), respondText(json())], {value: '{"name":"Ada"}'}, {body: '{'}],
  ['enum and const compare JSON text', [define('{"enum":[{"a":1,"b":2}]}'), bind(requestBody), notes], failed('SCHEMA_VALIDATION_FAILED'), {body: '{"b":2,"a":1}'}],
  // Assembling one block by block.
  ['begin, add, and commit', [begin(), property('name', 'string'), property('age', 'integer', 'optional'), commit, bind('{"name":"Ada"}'), note(json()), sd('setJsonAtPath', {NAME: 'doc', PATH: '$.age', VALUE: '1.5'}, 'stop'), notes], failed('SCHEMA_VALIDATION_FAILED')],
  ['extra properties are refused', [begin('reject'), commit, bind(requestBody), notes], failed('SCHEMA_VALIDATION_FAILED'), {body: '{"x":1}'}],
  ['extra properties are allowed', [begin('allow'), commit, bind(requestBody), respondText(json())], {value: '{"x":1}'}, {body: '{"x":1}'}],
  ['a property added again is replaced', [begin(), property('a', 'string'), property(' a ', 'number', 'optional'), commit, bind('{}'), bind('{"a":1}'), respondText(json())], {value: '{"a":1}'}],
  ['nothing is registered before commit', [begin(), respondText(hasSchema())], {value: 'false'}],
  ['begin replaces what was begun', [begin(), property('a', 'string'), begin(), commit, bind('{}'), respondText(json())], {value: '{}'}],
  ['add without begin', [property('a', 'string'), notes], failed('INVALID_SCHEMA')],
  ['commit without begin', [commit, notes], failed('INVALID_SCHEMA')],
  ['commit ends the definition', [begin(), commit, commit, notes], failed('INVALID_SCHEMA')],
  ['a dynamic property, type, and requirement', [begin(query('extra')), property(query('p'), query('t'), query('r')), commit, bind('{}'), notes], failed('SCHEMA_VALIDATION_FAILED'), {query: {extra: ' allow ', p: ' a ', t: ' null ', r: ' required '}}],
  ...[{p: ''}, {t: 'text'}, {r: 'yes'}].map((wrong): Case => [
    `refuses ${JSON.stringify(wrong)}`, [begin(), property(query('p'), query('t'), query('r')), notes], failed('INVALID_SCHEMA'), {query: {p: 'a', t: 'null', r: 'required', ...wrong}}
  ]),
  ['refuses another choice for extra properties', [begin(query('extra')), notes], failed('INVALID_SCHEMA'), {query: {extra: 'true'}}],
  ['a property named "__proto__"', [begin(), property('__proto__', 'string', 'optional'), commit, bind(requestBody), notes], failed('SCHEMA_VALIDATION_FAILED'), {body: '{"__proto__":"x"}'}],
  // Settings around the blocks.
  ['stop: an input of a block that fails first and continues', [sd('parseJsonWithSchema', {NAME: json('none'), TEXT: sd('toYaml', {NAME: 'none'}, 'stop'), ...S}), notes], failed('DATA_NOT_FOUND')],
  ['schema of a missing value', [respondText(schemaOf('none'))], failed('DATA_NOT_FOUND')]
];

describe.each([['YAML', yamlCases], ['schemas', schemaCases]])('Structured Data %s against the published browser extension', (_group, cases) => {
  it.each(cases)('%s', async (_label, statements, expected, request) => {
    expect(await runBrowser(statements, request), 'browser').toEqual(expected);
    expect(await run(statements, request), 'server').toEqual(expected);
  });
});

describe('Structured Data schema-parity fixture', async () => {
  const text = await readFile('tests/fixtures/structured-data/schema-parity.json', 'utf8');
  const fixture = JSON.parse(text) as {
    schemas: Array<{id: string; version: string; document: unknown}>;
    cases: Array<{name: string; schema: string; value: unknown; accepted: boolean}>;
  };

  it('is the recorded upstream file', async () => {
    const source = JSON.parse(await readFile('tests/fixtures/structured-data/schema-parity.source.json', 'utf8')) as {sha256: string};
    expect(createHash('sha256').update(text).digest('hex')).toBe(source.sha256);
  });

  it.each(fixture.cases.flatMap((entry) => (['parseJsonWithSchema', 'parseYamlWithSchema'] as const).map((opcode) => [entry.name, opcode, entry] as const)))(
    '%s (%s)',
    async (_name, opcode, {schema, value, accepted}) => {
      const [SCHEMA_ID, VERSION] = schema.split('@') as [string, string];
      const definitions = fixture.schemas.map(({id, version, document}) => define(JSON.stringify(document), {SCHEMA_ID: id, VERSION: version}));
      const statements = [...definitions, sd(opcode, {NAME: 'doc', TEXT: requestBody, SCHEMA_ID, VERSION}, 'stop'), respondText(sd('hasStructuredData', {NAME: 'doc'}))];
      const expected = accepted ? {value: 'true'} : failed('SCHEMA_VALIDATION_FAILED');
      const request = {body: JSON.stringify(value)};
      expect(await runBrowser(statements, request), 'browser').toEqual(expected);
      expect(await run(statements, request), 'server').toEqual(expected);
    }
  );
});

describe('Structured Data YAML and schemas in the compiler', () => {
  it.each<[string, StatementSpec, string, string]>([
    ['invalid YAML', parseYaml('['), 'TW2_STRUCTURED_INVALID_LITERAL', 'TEXT'],
    ['YAML past a limit', parseYaml(nest(66)), 'TW2_STRUCTURED_INVALID_LITERAL', 'TEXT'],
    ['YAML with a schema', bindYaml('['), 'TW2_STRUCTURED_INVALID_LITERAL', 'TEXT'],
    ['a schema that is not JSON', define('{'), 'TW2_STRUCTURED_INVALID_SCHEMA', 'TEXT'],
    ['a schema outside the subset', define('{"type":"text"}'), 'TW2_STRUCTURED_INVALID_SCHEMA', 'TEXT'],
    ['an id', bind('{}', 'stop', {SCHEMA_ID: 'Person'}), 'TW2_STRUCTURED_INVALID_SCHEMA', 'SCHEMA_ID'],
    ['a version', sd('deleteSchema', {SCHEMA_ID: 'person', VERSION: '1'}), 'TW2_STRUCTURED_INVALID_SCHEMA', 'VERSION'],
    ['extra properties', begin('maybe'), 'TW2_STRUCTURED_INVALID_SCHEMA', 'EXTRA'],
    ['a property name', property(' ', 'string'), 'TW2_STRUCTURED_INVALID_SCHEMA', 'PROPERTY'],
    ['a property type', property('a', 'text'), 'TW2_STRUCTURED_INVALID_SCHEMA', 'TYPE'],
    ['a requirement', property('a', 'string', 'yes'), 'TW2_STRUCTURED_INVALID_SCHEMA', 'REQUIRED']
  ])('stops at a literal that is known to fail: %s', async (_label, statement, code, input) => {
    const compiled = compileTurboWarpProjectV2(turboWarpProject([statement, notes]), await lockedRegistry(MANIFEST_LOCK_0_18));
    expect(compiled.diagnostics).toEqual([expect.objectContaining({code, sourceRef: expect.objectContaining({input})})]);
  });

  it('writes IR that reads back, validates, and runs', async () => {
    const {ir, codes} = await compile([
      define(), begin('allow'), property('a', 'string'), commit, define(), bindYaml('name: Ada'), parseYaml(requestBody),
      note(schemaOf()), note(hasSchema()), sd('deleteSchema', S), respondText(yaml())
    ]);
    expect(codes).toEqual([]);
    const text = JSON.stringify(ir);
    const parsed = parseDeployIrV2Json(text);
    expect(parsed).toEqual(ir);
    expect(validateDeployIrV2Subset(parsed)).toEqual([]);
    expect(() => parseDeployIrV2Json(text.replace('"schema":"drop"', '"schema":"other"'))).toThrow('unless it is drop or keep');
    expect(() => parseDeployIrV2Json(text.replace('"format":"yaml"', '"format":"toml"'))).toThrow('must be json or yaml');
    expect(() => parseDeployIrV2Json(text.replace('"kind":"schema-commit"', '"kind":"schema-commit","id":1'))).toThrow();
    const core = await loadGeneratedCore(ir);
    expect(await core.request({...serverRequest({body: 'b: 1\na: 2'})})).toMatchObject({status: 200, bodyText: 'a: 2\nb: 1'});
  });

  it('keeps schemas and the one being assembled inside a request', async () => {
    const {ir} = await compile([note(hasSchema()), define(), begin(), notes]);
    const core = await loadGeneratedCore(ir);
    for (let request = 0; request < 2; request += 1) {
      expect(await core.request(serverRequest())).toMatchObject({status: 200, bodyText: 'false'});
    }
  });

  it('depends on a package only when the project needs it', async () => {
    const yamlPackage = '@kubohiroya/turbowarp-yaml-json';
    const schemaPackage = '@kubohiroya/turbowarp-named-functions';
    const start = parseJson(requestBody);
    const cases: Array<[StatementSpec[], string[]]> = [
      [[start, respondText(json())], []],
      [[parseJson('{"kind":"yaml-stringify"}'), respondText(json())], []],
      // A literal is decoded by the compiler, and a schema that no block registers is never checked.
      [[parseYaml('a: 1'), respondText(json())], []],
      [[respondText(hasSchema())], []],
      [[parseYaml(requestBody), respondText(json())], [yamlPackage]],
      [[start, respondText(yaml())], [yamlPackage]],
      [[define(), bind(requestBody), respondText(json())], [schemaPackage]],
      [[begin(), commit, bindYaml(requestBody), respondText(json())], [schemaPackage, yamlPackage]]
    ];
    const versions = JSON.parse(await readFile('package.json', 'utf8')) as {dependencies: Record<string, string>};
    for (const [statements, names] of cases) {
      const {ir, codes} = await compile(statements);
      expect(codes).toEqual([]);
      const dependencies = Object.fromEntries(names.map((name) => [name, versions.dependencies[name]]));
      expect(generateHonoCore(ir).dependencies).toEqual(dependencies);
      expect(await loadGeneratedCore(ir)).toBeDefined();
      for (const [target, path] of [['cloudflare-workers', 'package.json'], ['firebase-functions', 'functions/package.json']] as const) {
        const result = compileDeployIrV2(ir, {target});
        if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
        const generated = JSON.parse(result.files[path]!) as {dependencies: Record<string, string>};
        expect(Object.fromEntries(Object.entries(generated.dependencies).filter(([name]) => name.startsWith('@kubohiroya/')))).toEqual(dependencies);
      }
    }
  });
});
