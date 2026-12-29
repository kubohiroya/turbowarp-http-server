import {CompilerManifestError} from './error.js';
import type {
  CompilerManifestArgument,
  CompilerManifestBlock,
  ManifestBlockType,
  ManifestEffect,
  ManifestResultType
} from './types.js';

interface ServerOperationSignature {
  opcode: string;
  blockType: ManifestBlockType;
  arguments: readonly CompilerManifestArgument[];
  resultType: ManifestResultType;
  effect: ManifestEffect;
  immutable: boolean;
}

const STRING = 'STRING' as const;
const NUMBER = 'NUMBER' as const;

export const KNOWN_SERVER_OPERATIONS: Readonly<Record<string, ServerOperationSignature>> = {
  'kvs.delete': signature(
    'deleteKey',
    'COMMAND',
    [{id: 'KEY', type: STRING}, {id: 'NAMESPACE', type: STRING}],
    'void',
    'storage-write',
    false
  ),
  'kvs.getText': signature(
    'getValue',
    'REPORTER',
    [{id: 'KEY', type: STRING}, {id: 'NAMESPACE', type: STRING}],
    'string',
    'storage-read'
  ),
  'kvs.has': signature(
    'hasKey',
    'BOOLEAN',
    [{id: 'KEY', type: STRING}, {id: 'NAMESPACE', type: STRING}],
    'boolean',
    'storage-read'
  ),
  'kvs.listKeys': signature(
    'listKeys',
    'REPORTER',
    [{id: 'NAMESPACE', type: STRING}],
    'json',
    'storage-read'
  ),
  'kvs.setText': signature(
    'setValue',
    'COMMAND',
    [{id: 'KEY', type: STRING}, {id: 'NAMESPACE', type: STRING}, {id: 'VALUE', type: STRING}],
    'void',
    'storage-write',
    false
  ),
  // Structured Data 0.11 to 0.18: every server-supported block of the published manifest. Phases 2
  // (YAML) and 3 (schema) are listed so the whole manifest registers; their lowering still stops.
  'structuredData.addSchemaProperty': signature(
    'addSchemaProperty',
    'COMMAND',
    [stringArgument('PROPERTY'), stringArgument('REQUIRED'), stringArgument('TYPE')],
    'void',
    'state'
  ),
  'structuredData.appendJson': signature(
    'appendJson',
    'COMMAND',
    [nameArgument(), pathArgument(), stringArgument('VALUE')],
    'void',
    'state'
  ),
  'structuredData.beginSchema': signature(
    'beginSchema',
    'COMMAND',
    [stringArgument('EXTRA'), stringArgument('SCHEMA_ID'), stringArgument('VERSION')],
    'void',
    'state'
  ),
  'structuredData.commitSchema': signature('commitSchema', 'COMMAND', [], 'void', 'state'),
  'structuredData.copyAtPath': signature(
    'copyAtPath',
    'COMMAND',
    [stringArgument('FROM'), nameArgument(), pathArgument(), pathArgument('SOURCE')],
    'void',
    'state'
  ),
  'structuredData.currentGet': signature('currentJsonAtPath', 'REPORTER', [pathArgument()], 'jsonText', 'control'),
  'structuredData.currentGetText': signature('currentTextAtPath', 'REPORTER', [pathArgument()], 'string', 'control'),
  'structuredData.currentIndex': signature('currentIndex', 'REPORTER', [], 'number', 'control'),
  'structuredData.currentKey': signature('currentKey', 'REPORTER', [], 'string', 'control'),
  'structuredData.currentValue': signature('currentValueJson', 'REPORTER', [], 'jsonText', 'control'),
  'structuredData.defineSchema': signature(
    'defineSchema',
    'COMMAND',
    [stringArgument('SCHEMA_ID'), stringArgument('TEXT'), stringArgument('VERSION')],
    'void',
    'state'
  ),
  'structuredData.delete': signature('deleteAtPath', 'COMMAND', [nameArgument(), pathArgument()], 'void', 'state'),
  'structuredData.deleteData': signature('deleteStructuredData', 'COMMAND', [nameArgument()], 'void', 'state'),
  'structuredData.deleteSchema': signature(
    'deleteSchema',
    'COMMAND',
    [stringArgument('SCHEMA_ID'), stringArgument('VERSION')],
    'void',
    'state'
  ),
  'structuredData.forEach': signature(
    'forEachAtPath',
    'LOOP',
    [{id: 'MAX', type: NUMBER, staticLiteral: true, minimum: 1}, nameArgument(), pathArgument()],
    'void',
    'control'
  ),
  'structuredData.get': signature('getJsonAtPath', 'REPORTER', [nameArgument(), pathArgument()], 'jsonText', 'pure'),
  'structuredData.getText': signature('getTextAtPath', 'REPORTER', [nameArgument(), pathArgument()], 'string', 'pure'),
  'structuredData.has': signature('hasPath', 'BOOLEAN', [nameArgument(), pathArgument()], 'boolean', 'pure'),
  'structuredData.hasData': signature('hasStructuredData', 'BOOLEAN', [nameArgument()], 'boolean', 'pure'),
  'structuredData.hasSchema': signature(
    'hasSchema',
    'BOOLEAN',
    [stringArgument('SCHEMA_ID'), stringArgument('VERSION')],
    'boolean',
    'pure'
  ),
  'structuredData.insertJson': signature(
    'insertJson',
    'COMMAND',
    [numberArgument('INDEX'), nameArgument(), pathArgument(), stringArgument('VALUE')],
    'void',
    'state'
  ),
  'structuredData.keys': signature('keysAtPath', 'REPORTER', [nameArgument(), pathArgument()], 'jsonText', 'pure'),
  'structuredData.length': signature('lengthAtPath', 'REPORTER', [nameArgument(), pathArgument()], 'number', 'pure'),
  'structuredData.parseJson': signature(
    'parseJson',
    'COMMAND',
    [nameArgument(), stringArgument('TEXT')],
    'void',
    'state'
  ),
  'structuredData.parseJsonWithSchema': signature(
    'parseJsonWithSchema',
    'COMMAND',
    [nameArgument(), stringArgument('SCHEMA_ID'), stringArgument('TEXT'), stringArgument('VERSION')],
    'void',
    'state'
  ),
  'structuredData.parseYaml': signature(
    'parseYaml',
    'COMMAND',
    [nameArgument(), stringArgument('TEXT')],
    'void',
    'state'
  ),
  'structuredData.parseYamlWithSchema': signature(
    'parseYamlWithSchema',
    'COMMAND',
    [nameArgument(), stringArgument('SCHEMA_ID'), stringArgument('TEXT'), stringArgument('VERSION')],
    'void',
    'state'
  ),
  'structuredData.schemaOf': signature('schemaOf', 'REPORTER', [nameArgument()], 'jsonText', 'pure'),
  'structuredData.set': signature(
    'setJsonAtPath',
    'COMMAND',
    [nameArgument(), pathArgument(), stringArgument('VALUE')],
    'void',
    'state'
  ),
  'structuredData.swapItems': signature(
    'swapItems',
    'COMMAND',
    [numberArgument('A'), numberArgument('B'), nameArgument(), pathArgument()],
    'void',
    'state'
  ),
  'structuredData.toJson': signature('toJson', 'REPORTER', [nameArgument()], 'jsonText', 'pure'),
  'structuredData.toYaml': signature('toYaml', 'REPORTER', [nameArgument()], 'yamlText', 'pure'),
  'structuredData.typeAtPath': signature('typeAtPath', 'REPORTER', [nameArgument(), pathArgument()], 'string', 'pure')
};

export function validateServerOperationHint(block: CompilerManifestBlock): void {
  const operation = block.server?.irOperation;
  if (block.server?.supported !== true) {
    if (operation !== undefined) operationMismatch(block, operation, 'unsupported blocks must not declare an operation');
    return;
  }
  if (operation === undefined) operationMismatch(block, '<missing>', 'supported blocks require an operation');
  const expected = KNOWN_SERVER_OPERATIONS[operation];
  if (expected === undefined) operationMismatch(block, operation, 'operation is not in the compiler allowlist');

  const actual = {
    opcode: block.opcode,
    blockType: block.blockType,
    arguments: operation === 'structuredData.forEach' ? withoutMaximum(block.arguments) : block.arguments,
    resultType: block.resultType,
    effect: block.effect,
    immutable: block.immutable
  };
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    operationMismatch(block, operation, 'block signature does not match the compiler allowlist');
  }
}

/** Structured Data up to 0.17 declares a maximum of 1000 for MAX. The compiler does not enforce it. */
function withoutMaximum(argumentsValue: readonly CompilerManifestArgument[]): CompilerManifestArgument[] {
  return argumentsValue.map((argument) => {
    if (argument.id !== 'MAX') return argument;
    const rest = {...argument};
    delete rest.maximum;
    return rest;
  });
}

function signature(
  opcode: string,
  blockType: ManifestBlockType,
  argumentsValue: readonly CompilerManifestArgument[],
  resultType: ManifestResultType,
  effect: ManifestEffect,
  immutable = true
): ServerOperationSignature {
  return {opcode, blockType, arguments: argumentsValue, resultType, effect, immutable};
}

/** Argument objects keep the manifest parser's key order, because signatures compare as JSON text. */
function stringArgument(id: string): CompilerManifestArgument {
  return {id, type: STRING};
}

function numberArgument(id: string): CompilerManifestArgument {
  return {id, type: NUMBER};
}

function nameArgument(): CompilerManifestArgument {
  return stringArgument('NAME');
}

function pathArgument(id = 'PATH'): CompilerManifestArgument {
  return {id, type: STRING, normalizesTo: 'pathSegments'};
}

function operationMismatch(block: CompilerManifestBlock, operation: string, reason: string): never {
  throw new CompilerManifestError(
    'TW2_MANIFEST_OPERATION_MISMATCH',
    `Manifest operation ${operation} on block ${block.opcode} is invalid: ${reason}.`
  );
}
