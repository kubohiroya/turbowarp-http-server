import {base64, hex, sha256} from './digest.js';
import {parseCompilerExtensionManifestJson} from './parse.js';
import {PUBLISHED_EXTENSIONS, PUBLISHED_MANIFESTS, type PublishedExtension, type PublishedRelease} from './published-extensions.js';
import {buildCompilerOpcodeRegistry} from './registry.js';
import type {CompilerManifestLock, CompilerOpcodeRegistry, ResolvedCompilerManifest} from './types.js';

export interface DetectedExtensions {
  /** What a lock file for this project would say. */
  lock: CompilerManifestLock;
  registry: CompilerOpcodeRegistry;
  /** Extensions that the compiler converts, but not in the version that this project has. */
  unknown: Array<{extensionId: string; reason: string}>;
}

/**
 * Makes the manifest lock of a project from the extensions saved in it. A release counts only when
 * the script has the same bytes, or the address names the exact version. Nothing is
 * downloaded, and an unknown version is never taken for a similar one.
 */
export async function detectProjectExtensions(project: unknown): Promise<DetectedExtensions> {
  const urls = record(record(project).extensionURLs);
  const pinned = pinnedScripts(project);
  const resolved: ResolvedCompilerManifest[] = [];
  const unknown: DetectedExtensions['unknown'] = [];
  for (const extension of PUBLISHED_EXTENSIONS) {
    const {extensionId, packageName} = extension;
    const pin = pinned.get(extensionId);
    if (pin === undefined && !Object.hasOwn(urls, extensionId)) {
      if (usesExtension(project, extensionId)) {
        unknown.push({extensionId, reason: 'the project does not say where the extension came from'});
      }
      continue;
    }
    const release = pin === undefined ? await findRelease(extension, urls[extensionId]) : findScript(extension, pin);
    if (typeof release === 'string') {
      unknown.push({extensionId, reason: release});
      continue;
    }
    const text = PUBLISHED_MANIFESTS[release.manifest]!;
    const manifest = parseCompilerExtensionManifestJson(text);
    const integrity = `sha256-${base64(await sha256(text))}` as const;
    resolved.push({
      lock: {
        extensionId,
        packageName,
        packageVersion: release.version,
        manifestFormatVersion: manifest.formatVersion,
        integrity,
        source: {kind: 'bundled', id: release.manifest}
      },
      manifest,
      exactIntegrity: integrity
    });
  }
  return {
    lock: {lockVersion: 1, extensions: resolved.map(({lock}) => lock)},
    registry: buildCompilerOpcodeRegistry(resolved),
    unknown
  };
}

/** The release, or why there is none. */
async function findRelease(extension: PublishedExtension, url: unknown): Promise<PublishedRelease | string> {
  if (typeof url !== 'string') return 'the address of the extension is not text';
  if (url.startsWith('data:')) {
    const script = decodeDataUrl(url);
    if (script === undefined) return 'the embedded extension cannot be read';
    return findScript(extension, hex(await sha256(script)));
  }
  const address = readPackageAddress(url);
  if (address?.packageName !== extension.packageName) {
    return 'the extension was loaded from an address that does not name an npm release';
  }
  const release = extension.releases.find(({version}) => version === address.version);
  if (release === undefined) return `this compiler was not checked against version ${address.version}`;
  return Object.hasOwn(release.scripts, address.file) ? release : 'the address is not that of the extension script';
}

function findScript(extension: PublishedExtension, hash: string): PublishedRelease | string {
  // Releases with the same script behave the same; the newest one names it.
  return (
    [...extension.releases].reverse().find(({scripts}) => Object.values(scripts).includes(hash)) ??
    'its script is not a release that this compiler was checked against'
  );
}

/**
 * TurboWarp Plus Editor records an extension from its catalog under `turboWarpPlus`, not in
 * extensionURLs. It runs the script only when the bytes have the SHA-256 recorded there.
 */
function pinnedScripts(project: unknown): Map<string, string> {
  const {extensions} = record(record(project).turboWarpPlus);
  const entries = (Array.isArray(extensions) ? extensions : []).map(record);
  return new Map(entries.map(({id, sha256: hash}) => [String(id), String(hash)]));
}

/** jsDelivr and unpkg serve the files of an npm release unchanged under its exact version. */
function readPackageAddress(url: string): {packageName: string; version: string; file: string} | undefined {
  const match =
    /^https:\/\/(?:cdn\.jsdelivr\.net\/npm|unpkg\.com)\/(@[a-z0-9-]+\/[a-z0-9-]+)@(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)\/dist\/([a-z0-9.-]+\.js)$/u.exec(url);
  return match === null ? undefined : {packageName: match[1]!, version: match[2]!, file: match[3]!};
}

function decodeDataUrl(url: string): Uint8Array | undefined {
  const comma = url.indexOf(',');
  if (comma < 0) return undefined;
  const body = url.slice(comma + 1);
  try {
    const text = decodeURIComponent(body);
    if (!/;base64$/iu.test(url.slice(0, comma))) return new TextEncoder().encode(text);
    return Uint8Array.from(atob(text), (character) => character.charCodeAt(0));
  } catch {
    return undefined;
  }
}

function usesExtension(project: unknown, extensionId: string): boolean {
  const {targets} = record(project);
  return (Array.isArray(targets) ? targets : []).some((target) =>
    Object.values(record(record(target).blocks)).some((block) => {
      const {opcode} = record(block);
      return typeof opcode === 'string' && opcode.startsWith(`${extensionId}_`);
    })
  );
}

function record(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
}
