import type {HtmlOperation} from '../html-builder.js';
import type {ScratchOperatorV2} from './ir-v2/operators.js';

export interface ScratchOperatorBlock {
  operator: ScratchOperatorV2;
  inputs: readonly string[];
  /** The slots take a boolean block, and an empty one is false. */
  booleanInputs: boolean;
}

const BLOCKS: Readonly<Record<string, ScratchOperatorBlock>> = {
  operator_add: numeric('add', 'NUM1', 'NUM2'),
  operator_subtract: numeric('subtract', 'NUM1', 'NUM2'),
  operator_multiply: numeric('multiply', 'NUM1', 'NUM2'),
  operator_divide: numeric('divide', 'NUM1', 'NUM2'),
  operator_mod: numeric('mod', 'NUM1', 'NUM2'),
  operator_round: numeric('round', 'NUM'),
  operator_random: numeric('random', 'FROM', 'TO'),
  operator_lt: numeric('less', 'OPERAND1', 'OPERAND2'),
  operator_equals: numeric('equal', 'OPERAND1', 'OPERAND2'),
  operator_gt: numeric('greater', 'OPERAND1', 'OPERAND2'),
  operator_letter_of: numeric('letter-of', 'LETTER', 'STRING'),
  operator_length: numeric('text-length', 'STRING'),
  operator_contains: numeric('text-contains', 'STRING1', 'STRING2'),
  operator_and: {operator: 'and', inputs: ['OPERAND1', 'OPERAND2'], booleanInputs: true},
  operator_or: {operator: 'or', inputs: ['OPERAND1', 'OPERAND2'], booleanInputs: true},
  operator_not: {operator: 'not', inputs: ['OPERAND'], booleanInputs: true},
  sensing_dayssince2000: numeric('days-since-2000')
};
const MATH_FUNCTIONS: Readonly<Record<string, ScratchOperatorV2>> = {
  abs: 'abs', floor: 'floor', ceiling: 'ceiling', sqrt: 'sqrt', sin: 'sin', cos: 'cos', tan: 'tan',
  asin: 'asin', acos: 'acos', atan: 'atan', ln: 'ln', log: 'log', 'e ^': 'exp', '10 ^': 'power-of-10'
};
const DATE_PARTS: Readonly<Record<string, ScratchOperatorV2>> = {
  year: 'current-year', month: 'current-month', date: 'current-date', dayofweek: 'current-dayofweek',
  hour: 'current-hour', minute: 'current-minute', second: 'current-second'
};
const OPCODES: ReadonlySet<string> = new Set([...Object.keys(BLOCKS), 'operator_join', 'operator_mathop', 'sensing_current']);

function numeric(operator: ScratchOperatorV2, ...inputs: string[]): ScratchOperatorBlock {
  return {operator, inputs, booleanInputs: false};
}

/** The HTML blocks of the extension, without its prefix. */
export const HTML_BLOCKS: Readonly<Record<string, {operation: HtmlOperation; inputs: readonly string[]}>> = {
  newHtmlElement: {operation: 'element', inputs: ['TAG']},
  htmlText: {operation: 'text', inputs: ['TEXT']},
  htmlSetAttribute: {operation: 'attribute', inputs: ['NODE', 'NAME', 'VALUE']},
  htmlAppendChild: {operation: 'append', inputs: ['PARENT', 'CHILD']},
  renderHtml: {operation: 'render', inputs: ['NODE']},
  renderHtmlDocument: {operation: 'document', inputs: ['TITLE', 'BODY']}
};

/** Whether a built-in reporter of Scratch runs on the server. */
export function isScratchOperatorOpcode(opcode: string): boolean {
  return OPCODES.has(opcode);
}

/** Undefined for another block, or for a menu value that Scratch does not have. */
export function readScratchOperator(opcode: string, fields: Readonly<Record<string, unknown>>): ScratchOperatorBlock | undefined {
  const menu = (name: string, values: Readonly<Record<string, ScratchOperatorV2>>): ScratchOperatorV2 | undefined => {
    const field = fields[name];
    const value = Array.isArray(field) ? String(field[0]).toLowerCase() : '';
    return Object.hasOwn(values, value) ? values[value] : undefined;
  };
  if (opcode === 'operator_mathop') {
    const operator = menu('OPERATOR', MATH_FUNCTIONS);
    return operator && numeric(operator, 'NUM');
  }
  if (opcode === 'sensing_current') {
    const operator = menu('CURRENTMENU', DATE_PARTS);
    return operator && numeric(operator);
  }
  return Object.hasOwn(BLOCKS, opcode) ? BLOCKS[opcode] : undefined;
}
