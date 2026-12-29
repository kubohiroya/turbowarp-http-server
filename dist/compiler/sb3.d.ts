/** Extensions are embedded in project.json, so it is far larger than the blocks alone. */
export declare const MAX_PROJECT_JSON_BYTES: number;
/** Reads project.json out of an SB3 file, which is a ZIP archive. */
export declare function readSb3Project(archive: Uint8Array, maxBytes?: number): Promise<string>;
export declare class Sb3Error extends Error {
    readonly cause?: unknown | undefined;
    constructor(message: string, cause?: unknown | undefined);
}
