import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, extname, join, resolve } from 'node:path';
import { compileProject, formatDiagnostic } from './compile.js';
import { resolveCompilerManifestLock } from './manifest/resolve.js';
import { readSb3Project } from './sb3.js';
import { parseDeployIrV2Json } from './ir-v2/index.js';
import { compileDeployIrV2 } from './pipeline/index.js';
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
export async function compileToDirectory(options) {
    const isSb3 = extname(options.input).toLowerCase() === '.sb3';
    if (isSb3 && options.format === 'ir')
        throw new Error('An .sb3 file is TurboWarp input, not deploy IR.');
    if (options.manifestLock !== undefined && options.format !== 'turbowarp-json') {
        throw new Error('manifestLock requires TurboWarp JSON input.');
    }
    const inputPath = resolve(options.input);
    const source = isSb3 ? await readSb3Project(await readFile(inputPath)) : await readFile(inputPath, 'utf8');
    const targetConfig = options.targetConfig === undefined
        ? undefined
        : JSON.parse(await readFile(resolve(options.targetConfig), 'utf8'));
    const pipeline = {
        target: options.target,
        targetConfig,
        featureFlags: { namedResponseBody: options.namedResponseBody === true }
    };
    const { files, ...output } = options.format === 'ir' ? compileIr(source, options.name, pipeline) : await compileSource(source, options, pipeline);
    await writeGeneratedFiles(resolve(options.output), files, options.force === true);
    return { ...output, files: Object.keys(files).sort() };
}
function compileIr(source, name, pipeline) {
    const parsed = parseDeployIrV2Json(source);
    const ir = name === undefined ? parsed : { ...parsed, name };
    const result = compileDeployIrV2(ir, pipeline);
    if (!result.ok)
        throw new CompilerDiagnosticsError(result.diagnostics);
    return { ir, diagnostics: [], files: result.files };
}
async function compileSource(source, { name, manifestLock }, pipeline) {
    const locked = manifestLock === undefined ? undefined : await resolveCompilerManifestLock(manifestLock);
    const result = await compileProject(JSON.parse(source), {
        ...pipeline,
        ...(name === undefined ? {} : { name }),
        ...(locked === undefined ? {} : { extensions: { ...locked, unknown: [] } })
    });
    if (!result.ok)
        throw new CompilerDiagnosticsError(result.diagnostics.filter(isError).map(mentionLockOption));
    const { ir, diagnostics, files, lock } = result;
    return { ir, diagnostics, files, lock };
}
function isError({ severity }) {
    return severity === 'error';
}
/** Only the command line can take a lock file. */
function mentionLockOption(diagnostic) {
    if (diagnostic.code !== 'TW2_EXTENSION_VERSION_UNKNOWN')
        return diagnostic;
    return { ...diagnostic, message: `${diagnostic.message} A lock file can name it with --manifest-lock.` };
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
//# sourceMappingURL=index.js.map