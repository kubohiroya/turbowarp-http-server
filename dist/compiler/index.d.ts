import { type AnyCompilerDiagnostic } from './compile.js';
import type { CompilerManifestLock } from './manifest/types.js';
import { type DeployIrV2 } from './ir-v2/index.js';
export * from './feature-flags.js';
export * from './adapters/index.js';
export * from './binary/index.js';
export * from './compile.js';
export * from './ir-v2/index.js';
export * from './manifest/index.js';
export * from './named-body/index.js';
export * from './pipeline/index.js';
export * from './runtime/index.js';
export * from './structured-data/index.js';
export * from './turbowarp-v2.js';
export * from './validator/index.js';
export type CompilerInputFormat = 'turbowarp-json' | 'ir';
export interface CompileOptions {
    input: string;
    output: string;
    format: CompilerInputFormat;
    force?: boolean;
    /** Name of the generated application. It replaces the name in the IR. */
    name?: string;
    target: string;
    targetConfig?: string;
    /** Lock file for the extensions. Without it, they are recognized from the project itself. */
    manifestLock?: string;
    namedResponseBody?: boolean;
}
export interface CompilerOutput {
    ir: DeployIrV2;
    diagnostics: AnyCompilerDiagnostic[];
    files: string[];
    /** The extension versions that the blocks were read with. Absent for IR input. */
    lock?: CompilerManifestLock;
}
export declare function compileToDirectory(options: CompileOptions): Promise<CompilerOutput>;
export declare class CompilerDiagnosticsError extends Error {
    readonly diagnostics: AnyCompilerDiagnostic[];
    constructor(diagnostics: AnyCompilerDiagnostic[]);
}
