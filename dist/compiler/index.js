import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, extname, join, resolve } from 'node:path';
import { compileTurboWarpProjectV2 } from './turbowarp-v2.js';
import { detectProjectExtensions } from './manifest/detect.js';
import { resolveCompilerManifestLock } from './manifest/resolve.js';
import { readSb3Project } from './sb3.js';
import { parseDeployIrV2Json } from './ir-v2/index.js';
import { compileDeployIrV2 } from './pipeline/index.js';
export * from './feature-flags.js';
export * from './adapters/index.js';
export * from './binary/index.js';
export * from './ir-v2/index.js';
export * from './manifest/index.js';
export * from './named-body/index.js';
export * from './pipeline/index.js';
export * from './runtime/index.js';
export { readSb3Project, Sb3Error } from './sb3.js';
export * from './structured-data/index.js';
export * from './turbowarp-v2.js';
export * from './validator/index.js';
export async function compileToDirectory(options) {
    const isSb3 = extname(options.input).toLowerCase() === '.sb3';
    if (isSb3 && options.format === 'ir')
        throw new Error('An .sb3 file is TurboWarp input, not deploy IR.');
    if (options.manifestLock !== undefined && options.format !== 'turbowarp-json') {
        throw new Error('manifestLock requires TurboWarp JSON input.');
    }
    const inputPath = resolve(options.input);
    const outputPath = resolve(options.output);
    const source = isSb3 ? readSb3Project(await readFile(inputPath)) : await readFile(inputPath, 'utf8');
    const project = options.format === 'ir' ? undefined : JSON.parse(source);
    const extensions = options.format === 'ir' ? undefined : await projectExtensions(project, options.manifestLock);
    const frontend = options.format === 'ir'
        ? { ir: parseDeployIrV2Json(source), diagnostics: [], warnings: [] }
        : compileTurboWarpProjectV2(project, extensions?.registry);
    const frontendErrors = [
        ...unknownExtensionErrors(extensions?.unknown ?? [], frontend.diagnostics),
        ...frontend.diagnostics.filter(({ severity }) => severity === 'error')
    ];
    if (frontendErrors.length > 0)
        throw new CompilerDiagnosticsError(frontendErrors);
    const ir = options.name === undefined ? frontend.ir : { ...frontend.ir, name: options.name };
    const targetConfig = options.targetConfig === undefined
        ? undefined
        : JSON.parse(await readFile(resolve(options.targetConfig), 'utf8'));
    const result = compileDeployIrV2(ir, {
        target: options.target,
        targetConfig,
        featureFlags: { namedResponseBody: options.namedResponseBody === true }
    });
    if (!result.ok)
        throw new CompilerDiagnosticsError(result.diagnostics);
    await writeGeneratedFiles(outputPath, result.files, options.force === true);
    return {
        ir,
        diagnostics: [...frontend.diagnostics, ...frontend.warnings],
        files: Object.keys(result.files).sort(),
        ...(extensions === undefined ? {} : { lock: extensions.lock })
    };
}
async function projectExtensions(project, manifestLock) {
    if (manifestLock === undefined)
        return detectProjectExtensions(project);
    const { lock, registry } = await resolveCompilerManifestLock(manifestLock);
    return { lock, registry, unknown: [] };
}
/** Says why the blocks of an extension stopped the conversion. Blocks that only the browser runs do not. */
function unknownExtensionErrors(unknown, diagnostics) {
    return unknown
        .filter(({ extensionId }) => diagnostics.some(({ message }) => message.includes(`${extensionId}_`)))
        .map(({ extensionId, reason }) => ({
        severity: 'error',
        code: 'TW2_EXTENSION_VERSION_UNKNOWN',
        message: `The version of the extension ${extensionId} is unknown: ${reason}. ` +
            'Add the extension again from the TurboWarp Plus catalog, update turbowarp-http-server, or pass --manifest-lock.'
    }));
}
async function writeGeneratedFiles(output, files, force) {
    await mkdir(output, { recursive: true });
    const existing = await readdir(output);
    if (existing.length > 0 && !force) {
        throw new Error(`Output directory is not empty: ${output}. Use --force to replace generated files.`);
    }
    for (const [relativePath, contents] of Object.entries(files)) {
        const destination = join(output, relativePath);
        await mkdir(dirname(destination), { recursive: true });
        await writeFile(destination, contents, 'utf8');
    }
}
export class CompilerDiagnosticsError extends Error {
    constructor(diagnostics) {
        super(diagnostics.map(formatDiagnostic).join('\n'));
        this.diagnostics = diagnostics;
        this.name = 'CompilerDiagnosticsError';
    }
}
export function formatDiagnostic(diagnostic) {
    const location = diagnosticLocation(diagnostic);
    return `[${diagnostic.code}]${location ? ` ${location}` : ''} ${diagnostic.message}`;
}
function diagnosticLocation(diagnostic) {
    if ('reason' in diagnostic) {
        return [diagnostic.targetId, diagnostic.routeId, diagnostic.sourceRef?.blockId].filter(Boolean).join(':');
    }
    if (diagnostic.code.startsWith('TW2_')) {
        const sourceRef = diagnostic.sourceRef;
        return [sourceRef?.targetName, sourceRef?.blockId].filter(Boolean).join(':');
    }
    return '';
}
//# sourceMappingURL=index.js.map