import type { HtmlOperation } from '../../html-builder.js';
/** The Scratch operators of IR v2: how many inputs each takes, and what it reports. */
export declare const SCRATCH_OPERATORS_V2: {
    readonly add: {
        readonly inputs: 2;
        readonly valueType: "number";
    };
    readonly subtract: {
        readonly inputs: 2;
        readonly valueType: "number";
    };
    readonly multiply: {
        readonly inputs: 2;
        readonly valueType: "number";
    };
    readonly divide: {
        readonly inputs: 2;
        readonly valueType: "number";
    };
    readonly mod: {
        readonly inputs: 2;
        readonly valueType: "number";
    };
    readonly round: {
        readonly inputs: 1;
        readonly valueType: "number";
    };
    readonly random: {
        readonly inputs: 2;
        readonly valueType: "number";
    };
    readonly less: {
        readonly inputs: 2;
        readonly valueType: "boolean";
    };
    readonly equal: {
        readonly inputs: 2;
        readonly valueType: "boolean";
    };
    readonly greater: {
        readonly inputs: 2;
        readonly valueType: "boolean";
    };
    readonly and: {
        readonly inputs: 2;
        readonly valueType: "boolean";
    };
    readonly or: {
        readonly inputs: 2;
        readonly valueType: "boolean";
    };
    readonly not: {
        readonly inputs: 1;
        readonly valueType: "boolean";
    };
    readonly 'to-boolean': {
        readonly inputs: 1;
        readonly valueType: "boolean";
    };
    readonly 'letter-of': {
        readonly inputs: 2;
        readonly valueType: "string";
    };
    readonly 'text-length': {
        readonly inputs: 1;
        readonly valueType: "number";
    };
    readonly 'text-contains': {
        readonly inputs: 2;
        readonly valueType: "boolean";
    };
    readonly abs: {
        readonly inputs: 1;
        readonly valueType: "number";
    };
    readonly floor: {
        readonly inputs: 1;
        readonly valueType: "number";
    };
    readonly ceiling: {
        readonly inputs: 1;
        readonly valueType: "number";
    };
    readonly sqrt: {
        readonly inputs: 1;
        readonly valueType: "number";
    };
    readonly sin: {
        readonly inputs: 1;
        readonly valueType: "number";
    };
    readonly cos: {
        readonly inputs: 1;
        readonly valueType: "number";
    };
    readonly tan: {
        readonly inputs: 1;
        readonly valueType: "number";
    };
    readonly asin: {
        readonly inputs: 1;
        readonly valueType: "number";
    };
    readonly acos: {
        readonly inputs: 1;
        readonly valueType: "number";
    };
    readonly atan: {
        readonly inputs: 1;
        readonly valueType: "number";
    };
    readonly ln: {
        readonly inputs: 1;
        readonly valueType: "number";
    };
    readonly log: {
        readonly inputs: 1;
        readonly valueType: "number";
    };
    readonly exp: {
        readonly inputs: 1;
        readonly valueType: "number";
    };
    readonly 'power-of-10': {
        readonly inputs: 1;
        readonly valueType: "number";
    };
    readonly 'days-since-2000': {
        readonly inputs: 0;
        readonly valueType: "number";
    };
    readonly 'current-year': {
        readonly inputs: 0;
        readonly valueType: "number";
    };
    readonly 'current-month': {
        readonly inputs: 0;
        readonly valueType: "number";
    };
    readonly 'current-date': {
        readonly inputs: 0;
        readonly valueType: "number";
    };
    readonly 'current-dayofweek': {
        readonly inputs: 0;
        readonly valueType: "number";
    };
    readonly 'current-hour': {
        readonly inputs: 0;
        readonly valueType: "number";
    };
    readonly 'current-minute': {
        readonly inputs: 0;
        readonly valueType: "number";
    };
    readonly 'current-second': {
        readonly inputs: 0;
        readonly valueType: "number";
    };
};
/** The HTML builder of the extension: what each operation takes. All of it is text. */
export declare const HTML_OPERATIONS_V2: {
    readonly element: 1;
    readonly text: 1;
    readonly attribute: 3;
    readonly append: 2;
    readonly render: 1;
    readonly document: 2;
};
export declare function isHtmlOperationV2(value: unknown): value is HtmlOperation;
export type ScratchOperatorV2 = keyof typeof SCRATCH_OPERATORS_V2;
export declare function isScratchOperatorV2(value: unknown): value is ScratchOperatorV2;
