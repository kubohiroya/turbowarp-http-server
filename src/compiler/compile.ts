/**
 * The compiler without files or a command line. It uses only what browsers and Node.js have in
 * common, so an editor can convert the open project. The CLI goes through the same function.
 */
import type {CompilerFeatureFlags} from './feature-flags.js';
import type {CompilerDiagnosticV2, DeployIrV2} from './ir-v2/types.js';
import {detectProjectExtensions, type DetectedExtensions} from './manifest/detect.js';
import type {CompilerManifestLock} from './manifest/types.js';
import {compileDeployIrV2} from './pipeline/compiler.js';
import type {GeneratedProject, PipelineDiagnostic} from './pipeline/types.js';
import {compileTurboWarpProjectV2} from './turbowarp-v2.js';

export {readSb3Project, Sb3Error} from './sb3.js';
export type {CompilerDiagnosticV2, DeployIrV2, SourceRefV2} from './ir-v2/types.js';
export type {CompilerManifestLock} from './manifest/types.js';
export type {GeneratedProject, PipelineDiagnostic} from './pipeline/types.js';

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
} & ({ok: true; ir: DeployIrV2; files: GeneratedProject} | {ok: false});

/** Converts the parsed project.json of a TurboWarp project. Nothing is written or downloaded. */
export async function compileProject(project: unknown, options: CompileProjectOptions): Promise<CompileProjectResult> {
  const {lock, registry, unknown} = options.extensions ?? (await detectProjectExtensions(project));
  const frontend = compileTurboWarpProjectV2(project, registry);
  const diagnostics: AnyCompilerDiagnostic[] = [
    ...unknownExtensionErrors(unknown, frontend.diagnostics),
    ...frontend.diagnostics,
    ...frontend.warnings
  ];
  if (diagnostics.some(({severity}) => severity === 'error')) return {ok: false, diagnostics, lock};
  const ir = options.name === undefined ? frontend.ir : {...frontend.ir, name: options.name};
  const {target, targetConfig, featureFlags = {}} = options;
  const result = compileDeployIrV2(ir, {target, targetConfig, featureFlags});
  if (!result.ok) return {ok: false, diagnostics: [...result.diagnostics, ...diagnostics], lock};
  return {ok: true, ir, files: result.files, diagnostics, lock};
}

/** Says why the blocks of an extension stopped the conversion. Blocks that only the browser runs do not. */
function unknownExtensionErrors(
  unknown: DetectedExtensions['unknown'],
  diagnostics: readonly CompilerDiagnosticV2[]
): CompilerDiagnosticV2[] {
  return unknown
    .filter(({extensionId}) => diagnostics.some(({message}) => message.includes(`${extensionId}_`)))
    .map(({extensionId, reason}) => ({
      severity: 'error',
      code: 'TW2_EXTENSION_VERSION_UNKNOWN',
      message:
        `The version of the extension ${extensionId} is unknown: ${reason}. ` +
        'Add the extension again from the TurboWarp Plus catalog, or update turbowarp-http-server.'
    }));
}

export function formatDiagnostic(diagnostic: AnyCompilerDiagnostic): string {
  const location = diagnosticLocation(diagnostic);
  return `[${diagnostic.code}]${location ? ` ${location}` : ''} ${diagnostic.message}`;
}

function diagnosticLocation(diagnostic: AnyCompilerDiagnostic): string {
  if ('reason' in diagnostic) {
    return [diagnostic.targetId, diagnostic.routeId, diagnostic.sourceRef?.blockId].filter(Boolean).join(':');
  }
  return [diagnostic.sourceRef?.targetName, diagnostic.sourceRef?.blockId].filter(Boolean).join(':');
}
