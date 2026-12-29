import { detectProjectExtensions } from './manifest/detect.js';
import { compileDeployIrV2 } from './pipeline/compiler.js';
import { compileTurboWarpProjectV2 } from './turbowarp-v2.js';
export { readSb3Project, Sb3Error } from './sb3.js';
/** Converts the parsed project.json of a TurboWarp project. Nothing is written or downloaded. */
export async function compileProject(project, options) {
    const { lock, registry, unknown } = options.extensions ?? (await detectProjectExtensions(project));
    const frontend = compileTurboWarpProjectV2(project, registry);
    const diagnostics = [
        ...unknownExtensionErrors(unknown, frontend.diagnostics),
        ...frontend.diagnostics,
        ...frontend.warnings
    ];
    if (diagnostics.some(({ severity }) => severity === 'error'))
        return { ok: false, diagnostics, lock };
    const ir = options.name === undefined ? frontend.ir : { ...frontend.ir, name: options.name };
    const { target, targetConfig, featureFlags = {} } = options;
    const result = compileDeployIrV2(ir, { target, targetConfig, featureFlags });
    if (!result.ok)
        return { ok: false, diagnostics: [...result.diagnostics, ...diagnostics], lock };
    return { ok: true, ir, files: result.files, diagnostics, lock };
}
/** Says why the blocks of an extension stopped the conversion. Blocks that only the browser runs do not. */
function unknownExtensionErrors(unknown, diagnostics) {
    return unknown
        .filter(({ extensionId }) => diagnostics.some(({ message }) => message.includes(`${extensionId}_`)))
        .map(({ extensionId, reason }) => ({
        severity: 'error',
        code: 'TW2_EXTENSION_VERSION_UNKNOWN',
        message: `The version of the extension ${extensionId} is unknown: ${reason}. ` +
            'Add the extension again from the TurboWarp Plus catalog, or update turbowarp-http-server.'
    }));
}
export function formatDiagnostic(diagnostic) {
    const location = diagnosticLocation(diagnostic);
    return `[${diagnostic.code}]${location ? ` ${location}` : ''} ${diagnostic.message}`;
}
function diagnosticLocation(diagnostic) {
    if ('reason' in diagnostic) {
        return [diagnostic.targetId, diagnostic.routeId, diagnostic.sourceRef?.blockId].filter(Boolean).join(':');
    }
    return [diagnostic.sourceRef?.targetName, diagnostic.sourceRef?.blockId].filter(Boolean).join(':');
}
//# sourceMappingURL=compile.js.map