import type { HtmlOperation } from '../html-builder.js';
import type { ScratchOperatorV2 } from './ir-v2/operators.js';
export interface ScratchOperatorBlock {
    operator: ScratchOperatorV2;
    inputs: readonly string[];
    /** The slots take a boolean block, and an empty one is false. */
    booleanInputs: boolean;
}
/** The HTML blocks of the extension, without its prefix. */
export declare const HTML_BLOCKS: Readonly<Record<string, {
    operation: HtmlOperation;
    inputs: readonly string[];
}>>;
/** Whether a built-in reporter of Scratch runs on the server. */
export declare function isScratchOperatorOpcode(opcode: string): boolean;
/** Undefined for another block, or for a menu value that Scratch does not have. */
export declare function readScratchOperator(opcode: string, fields: Readonly<Record<string, unknown>>): ScratchOperatorBlock | undefined;
