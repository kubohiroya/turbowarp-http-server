import type { CompilerManifestLock, CompilerOpcodeRegistry } from './types.js';
export interface DetectedExtensions {
    /** What a lock file for this project would say. */
    lock: CompilerManifestLock;
    registry: CompilerOpcodeRegistry;
    /** Extensions that the compiler converts, but not in the version that this project has. */
    unknown: Array<{
        extensionId: string;
        reason: string;
    }>;
}
/**
 * Makes the manifest lock of a project from the extensions saved in it. A release counts only when
 * the embedded script has the same bytes, or the address names the exact version. Nothing is
 * downloaded, and an unknown version is never taken for a similar one.
 */
export declare function detectProjectExtensions(project: unknown): Promise<DetectedExtensions>;
