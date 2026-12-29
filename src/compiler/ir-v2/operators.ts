import type {HtmlOperation} from '../../html-builder.js';

/** The Scratch operators of IR v2: how many inputs each takes, and what it reports. */
export const SCRATCH_OPERATORS_V2 = {
  add: {inputs: 2, valueType: 'number'},
  subtract: {inputs: 2, valueType: 'number'},
  multiply: {inputs: 2, valueType: 'number'},
  divide: {inputs: 2, valueType: 'number'},
  mod: {inputs: 2, valueType: 'number'},
  round: {inputs: 1, valueType: 'number'},
  random: {inputs: 2, valueType: 'number'},
  less: {inputs: 2, valueType: 'boolean'},
  equal: {inputs: 2, valueType: 'boolean'},
  greater: {inputs: 2, valueType: 'boolean'},
  and: {inputs: 2, valueType: 'boolean'},
  or: {inputs: 2, valueType: 'boolean'},
  not: {inputs: 1, valueType: 'boolean'},
  'to-boolean': {inputs: 1, valueType: 'boolean'},
  'letter-of': {inputs: 2, valueType: 'string'},
  'text-length': {inputs: 1, valueType: 'number'},
  'text-contains': {inputs: 2, valueType: 'boolean'},
  abs: {inputs: 1, valueType: 'number'},
  floor: {inputs: 1, valueType: 'number'},
  ceiling: {inputs: 1, valueType: 'number'},
  sqrt: {inputs: 1, valueType: 'number'},
  sin: {inputs: 1, valueType: 'number'},
  cos: {inputs: 1, valueType: 'number'},
  tan: {inputs: 1, valueType: 'number'},
  asin: {inputs: 1, valueType: 'number'},
  acos: {inputs: 1, valueType: 'number'},
  atan: {inputs: 1, valueType: 'number'},
  ln: {inputs: 1, valueType: 'number'},
  log: {inputs: 1, valueType: 'number'},
  exp: {inputs: 1, valueType: 'number'},
  'power-of-10': {inputs: 1, valueType: 'number'},
  'days-since-2000': {inputs: 0, valueType: 'number'},
  'current-year': {inputs: 0, valueType: 'number'},
  'current-month': {inputs: 0, valueType: 'number'},
  'current-date': {inputs: 0, valueType: 'number'},
  'current-dayofweek': {inputs: 0, valueType: 'number'},
  'current-hour': {inputs: 0, valueType: 'number'},
  'current-minute': {inputs: 0, valueType: 'number'},
  'current-second': {inputs: 0, valueType: 'number'}
} as const satisfies Record<string, {inputs: number; valueType: 'number' | 'boolean' | 'string'}>;

/** The HTML builder of the extension: what each operation takes. All of it is text. */
export const HTML_OPERATIONS_V2 = {element: 1, text: 1, attribute: 3, append: 2, render: 1, document: 2} as const satisfies Record<HtmlOperation, number>;

export function isHtmlOperationV2(value: unknown): value is HtmlOperation {
  return typeof value === 'string' && Object.hasOwn(HTML_OPERATIONS_V2, value);
}

export type ScratchOperatorV2 = keyof typeof SCRATCH_OPERATORS_V2;

export function isScratchOperatorV2(value: unknown): value is ScratchOperatorV2 {
  return typeof value === 'string' && Object.hasOwn(SCRATCH_OPERATORS_V2, value);
}
