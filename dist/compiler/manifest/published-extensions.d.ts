export interface PublishedRelease {
    version: string;
    /** Key of PUBLISHED_MANIFESTS. */
    manifest: string;
    /** SHA-256 of each script in `dist/`. */
    scripts: Readonly<Record<string, string>>;
}
export interface PublishedExtension {
    extensionId: string;
    packageName: string;
    /** Oldest first. */
    releases: readonly PublishedRelease[];
}
export declare const PUBLISHED_EXTENSIONS: readonly PublishedExtension[];
/** The exact `dist/extension-manifest.json` of the releases. */
export declare const PUBLISHED_MANIFESTS: Readonly<Record<string, string>>;
