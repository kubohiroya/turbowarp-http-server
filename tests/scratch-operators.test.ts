import VirtualMachine from '@scratch/scratch-vm';
import {afterEach, describe, expect, it, vi} from 'vitest';
import {SCRATCH_OPERATORS_V2, type ScratchOperatorV2} from '../src/compiler/index.js';
import {isScratchOperatorOpcode, readScratchOperator} from '../src/compiler/scratch-blocks.js';
import {scratchOperator} from '../src/scratch-operators.js';

const VALUES: unknown[] = [
  '', ' ', '0', '1', '1.0', '-3', '2.5', '10', '9', '1e3', '0x10', 'abc', 'ABC', 'b', '猫', 'true', 'FALSE', 'Infinity',
  '-Infinity', 'NaN', 0, -0, 1, 2.5, -7, 90, 270, -90, -270, 450, Infinity, -Infinity, NaN, true, false
];
const MATH = ['abs', 'floor', 'ceiling', 'sqrt', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'ln', 'log', 'e ^', '10 ^'];
const DATE = ['YEAR', 'MONTH', 'DATE', 'DAYOFWEEK', 'HOUR', 'MINUTE', 'SECOND'];
const PLAIN = [
  'add', 'subtract', 'multiply', 'divide', 'mod', 'round', 'random', 'lt', 'equals', 'gt', 'letter_of', 'length',
  'contains', 'and', 'or', 'not'
].map((name) => `operator_${name}`);

const cases: Array<[string, Record<string, string>]> = [
  ...PLAIN.map((opcode): [string, Record<string, string>] => [opcode, {}]),
  ...MATH.map((OPERATOR): [string, Record<string, string>] => ['operator_mathop', {OPERATOR}]),
  ['sensing_dayssince2000', {}],
  ...DATE.map((CURRENTMENU): [string, Record<string, string>] => ['sensing_current', {CURRENTMENU}])
];

const {runtime} = new VirtualMachine() as unknown as {
  runtime: {getOpcodeFunction(opcode: string): (args: Record<string, unknown>) => unknown};
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('Scratch operators on the server', () => {
  it.each(cases)('%s %j reports what the Scratch VM reports', (opcode, menus) => {
    vi.useFakeTimers({now: new Date('2026-12-29T23:58:57.500Z')});
    vi.spyOn(Math, 'random').mockReturnValue(0.73);
    const block = readScratchOperator(opcode, Object.fromEntries(Object.entries(menus).map(([key, value]) => [key, [value, null]])));
    expect(isScratchOperatorOpcode(opcode)).toBe(true);
    const {operator, inputs} = block!;
    const {inputs: count, valueType} = SCRATCH_OPERATORS_V2[operator];
    expect(inputs).toHaveLength(count);
    for (const a of inputs.length > 0 ? VALUES : [undefined]) {
      for (const b of inputs.length > 1 ? VALUES : [undefined]) {
        const values = [a, b].slice(0, inputs.length);
        const expected = runtime.getOpcodeFunction(opcode)({...menus, ...Object.fromEntries(inputs.map((name, index) => [name, values[index]]))});
        const actual = scratchOperator(operator, values);
        expect({values, result: actual}).toEqual({values, result: expected});
        expect(typeof actual).toBe(valueType);
      }
    }
  });

  it('has a block for every operator, except the cast that the compiler adds', () => {
    const covered = new Set(cases.map(([opcode, menus]) =>
      readScratchOperator(opcode, Object.fromEntries(Object.entries(menus).map(([key, value]) => [key, [value, null]])))?.operator));
    const missing = (Object.keys(SCRATCH_OPERATORS_V2) as ScratchOperatorV2[]).filter((operator) => !covered.has(operator));
    expect(missing).toEqual(['to-boolean']);
  });

  it('casts to a boolean as Scratch does', () => {
    for (const value of VALUES) {
      expect(scratchOperator('to-boolean', [value])).toBe(!runtime.getOpcodeFunction('operator_not')({OPERAND: value}));
    }
  });
});
