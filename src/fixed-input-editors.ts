import {createFixedInputRegistration, fixedChoiceBinding, fixedNumberBinding, readFixedNumber} from '@kubohiroya/turbowarp-extension-data-editor';
import type {FixedInputBinding, FixedInputEditorOptions, LiteralValue} from '@kubohiroya/turbowarp-extension-data-editor';
import {fixedInputBundle} from './fixed-input-schema.js';

const extensionId = 'kubohiroyaturbowarphttpserver';
const repository = 'turbowarp-http-server';
const number = (opcode: string, argument: string, validate?: (candidate: LiteralValue) => boolean): FixedInputBinding =>
  fixedNumberBinding({argument, schemaBundle: fixedInputBundle(opcode, argument), ...(validate ? {validate} : {})});
const choice = (opcode: string, argument: string, values: readonly string[], normalize: (value: string) => string): FixedInputBinding =>
  fixedChoiceBinding({argument, schemaBundle: fixedInputBundle(opcode, argument), choices: values.map(value => ({value})), normalize});
const editor = (opcode: string, bindings: readonly FixedInputBinding[]): FixedInputEditorOptions => ({
  apiVersion: 1, extensionId, editorId: `${opcode}-fixed-inputs`, opcodes: [`${extensionId}_${opcode}`],
  contractId: `${repository}/${opcode}`, contractRevision: 'fixed-inputs-v1', bindings,
  validationContext: () => ({consumerId: repository, nowMs: 0, settings: null})
});
/** The runtime drops the fraction before it uses the size. */
const isBodySize = (candidate: LiteralValue): boolean => {
  const size = Math.trunc(readFixedNumber(candidate));
  return Number.isSafeInteger(size) && size >= 1;
};
const lowercase = (value: string) => value.toLowerCase();

export const fixedInputEditors: readonly FixedInputEditorOptions[] = [
  editor('changeHandlerVariable', [number('changeHandlerVariable', 'AMOUNT')]),
  editor('setHttpStatus', [number('setHttpStatus', 'STATUS')]),
  editor('respondWithNamedBody', [
    choice('respondWithNamedBody', 'KIND', ['structured', 'document', 'binary', 'asset'], lowercase),
    choice('respondWithNamedBody', 'SCOPE', ['target', 'project'], lowercase),
    choice('respondWithNamedBody', 'REPRESENTATION', ['json', 'yaml', 'html', 'markdown', 'raw'], lowercase),
    number('respondWithNamedBody', 'MAX_BYTES', isBodySize)
  ]),
  editor('markdownHeading', [number('markdownHeading', 'LEVEL')])
];

export const fixedInputRegistration = (scratch: unknown) =>
  createFixedInputRegistration(scratch, () => fixedInputEditors, {waitForProject: true});
