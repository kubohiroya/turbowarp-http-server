/**
 * The compiler without files or a command line. It uses only what browsers and Node.js have in
 * common, so an editor can convert the open project. The CLI goes through the same function.
 */
import type { CompilerFeatureFlags } from './feature-flags.js';
import type { CompilerDiagnosticV2, DeployIrV2 } from './ir-v2/types.js';
import { type DetectedExtensions } from './manifest/detect.js';
import type { CompilerManifestLock } from './manifest/types.js';
import type { GeneratedProject, PipelineDiagnostic } from './pipeline/types.js';
export { readSb3Project, Sb3Error } from './sb3.js';
export type { CompilerDiagnosticV2, DeployIrV2, SourceRefV2 } from './ir-v2/types.js';
export type { CompilerManifestLock } from './manifest/types.js';
export type { GeneratedProject, PipelineDiagnostic } from './pipeline/types.js';
export type AnyCompilerDiagnostic = CompilerDiagnosticV2 | PipelineDiagnostic;
export interface CompileProjectOptions {
    /** `cloudflare-workers` or `firebase-functions`. */
    target: string;
    targetConfig?: unknown;
    /** Name of the generated application. */
    name?: string;
    featureFlags?: Partial<CompilerFeatureFlags>;
    /** The extensions to read the blocks with. Without it, they are recognized from the project itself. */
    extensions?: DetectedExtensions;
}
export type CompileProjectResult = {
    /** Errors, and warnings about blocks that work differently on the server. */
    diagnostics: AnyCompilerDiagnostic[];
    /** The extension versions that the blocks were read with. */
    lock: CompilerManifestLock;
} & ({
    ok: true;
    ir: DeployIrV2;
    files: GeneratedProject;
} | {
    ok: false;
});
/** Converts the parsed project.json of a TurboWarp project. Nothing is written or downloaded. */
export declare function compileProject(project: unknown, options: CompileProjectOptions): Promise<CompileProjectResult>;
export declare function formatDiagnostic(diagnostic: AnyCompilerDiagnostic): string;
