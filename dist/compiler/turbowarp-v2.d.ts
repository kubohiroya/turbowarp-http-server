import { type CompilerDiagnosticV2, type DeployIrV2 } from './ir-v2/types.js';
import type { CompilerOpcodeRegistry } from './manifest/types.js';
/** A project.json has no title, so every project gets this name unless the caller gives one. */
export declare const DEFAULT_APPLICATION_NAME = "turbowarp-worker";
export interface CompileTurboWarpProjectV2Result {
    ir: DeployIrV2;
    diagnostics: CompilerDiagnosticV2[];
    /** What the author should know about a project that compiles. */
    warnings: CompilerDiagnosticV2[];
}
/** Compiles the locked server-executable TurboWarp subset directly into typed IR v2. */
export declare function compileTurboWarpProjectV2(value: unknown, registry?: CompilerOpcodeRegistry): CompileTurboWarpProjectV2Result;
