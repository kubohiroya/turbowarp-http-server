import {
  compileTurboWarpProjectV2,
  resolveCompilerManifestLock,
  validateDeployIrV2Subset,
  type CompilerOpcodeRegistry,
  type DeployIrV2
} from '../src/compiler/index.js';
import {loadGeneratedCore} from './conformance/harness.js';

/** Builds small TurboWarp projects that use Structured Data and runs them through the real pipeline. */

export const SD = 'kubohiroyastructureddata_';
export const HTTP = 'kubohiroyaturbowarphttpserver_';
export const MANIFEST_LOCK = 'tests/fixtures/compiler-manifests/turbowarp-server.lock.json';
/** The same lock with Structured Data 0.18.1, whose blocks say what a failure does. */
export const MANIFEST_LOCK_0_18 = 'tests/fixtures/compiler-manifests/structured-data-0.18.lock.json';

/** A literal string, a literal number, or a reporter block. */
export type InputSpec = string | number | ReporterSpec;
export interface ReporterSpec {
  opcode: string;
  inputs?: Record<string, InputSpec>;
  onError?: string;
}
export interface StatementSpec {
  opcode: string;
  inputs?: Record<string, InputSpec>;
  substack?: StatementSpec[];
  onError?: string;
}

export function block(opcode: string, inputs: Record<string, InputSpec> = {}, substack?: StatementSpec[]): StatementSpec {
  return substack === undefined ? {opcode, inputs} : {opcode, inputs, substack};
}

export function reporter(opcode: string, inputs: Record<string, InputSpec> = {}): ReporterSpec {
  return {opcode, inputs};
}

export function query(name: string): ReporterSpec {
  return reporter(`${HTTP}queryParameter`, {NAME: name});
}

export const requestBody: ReporterSpec = reporter(`${HTTP}currentRequestBody`);

export function respondText(body: InputSpec): StatementSpec {
  return block(`${HTTP}respondWithText`, {BODY: body});
}

/** One stage with one HTTP hat whose handler is `statements`, as TurboWarp stores it in project.json. */
export function turboWarpProject(statements: readonly StatementSpec[]): Record<string, unknown> {
  const blocks: Record<string, {opcode: string; next: string | null; parent: string | null; topLevel: boolean; inputs: Record<string, unknown>; fields?: Record<string, unknown>}> = {};
  let counter = 0;
  const nextId = (prefix: string) => `${prefix}${(counter += 1)}`;
  const inputsOf = (ownerId: string, inputs: Record<string, InputSpec> = {}): Record<string, unknown> =>
    Object.fromEntries(
      Object.entries(inputs).map(([name, spec]) => {
        if (typeof spec === 'string') return [name, [1, [10, spec]]];
        if (typeof spec === 'number') return [name, [1, [4, String(spec)]]];
        const id = nextId('reporter');
        blocks[id] = {opcode: spec.opcode, next: null, parent: ownerId, topLevel: false, inputs: {}};
        if (spec.onError !== undefined) blocks[id].fields = {ON_ERROR: [spec.onError, null]};
        blocks[id].inputs = inputsOf(id, spec.inputs);
        return [name, [3, id, [10, '']]];
      })
    );
  const stack = (specs: readonly StatementSpec[], parent: string): string | null => {
    let first: string | null = null;
    let previous: string | null = null;
    for (const spec of specs) {
      const id = nextId('block');
      const current: (typeof blocks)[string] = {
        opcode: spec.opcode,
        next: null,
        parent: previous ?? parent,
        topLevel: false,
        inputs: {},
        ...(spec.onError === undefined ? {} : {fields: {ON_ERROR: [spec.onError, null]}})
      };
      blocks[id] = current;
      current.inputs = inputsOf(id, spec.inputs);
      if (spec.substack !== undefined) {
        const body = stack(spec.substack, id);
        if (body !== null) current.inputs.SUBSTACK = [2, body];
      }
      if (previous === null) first = id;
      else blocks[previous]!.next = id;
      previous = id;
    }
    return first;
  };
  blocks.hat = {opcode: `${HTTP}whenHttpRequestReceived`, next: null, parent: null, topLevel: true, inputs: {}};
  blocks.hat.next = stack(statements, 'hat');
  return {targets: [{isStage: true, name: 'Stage', blocks}]};
}

const registries = new Map<string, Promise<CompilerOpcodeRegistry>>();

export function lockedRegistry(lock = MANIFEST_LOCK): Promise<CompilerOpcodeRegistry> {
  let registry = registries.get(lock);
  if (registry === undefined) {
    registry = resolveCompilerManifestLock(lock).then((resolved) => resolved.registry);
    registries.set(lock, registry);
  }
  return registry;
}

/** What a project does on the server: stops at compile time, responds, or fails with a runtime code. */
export type ServerOutcome = {compile: string[]} | {value: string} | {error: string};

export interface ServerRequest {
  query?: Record<string, string>;
  body?: string;
}

export interface CompileResult {
  ir: DeployIrV2;
  codes: string[];
}

/** Frontend lowering followed by the target-neutral validator, as compileToDirectory runs them. */
export async function compileProject(
  statements: readonly StatementSpec[],
  transform?: (ir: DeployIrV2) => void,
  lock = MANIFEST_LOCK
): Promise<CompileResult> {
  const compiled = compileTurboWarpProjectV2(turboWarpProject(statements), await lockedRegistry(lock));
  if (compiled.diagnostics.length > 0) return {ir: compiled.ir, codes: compiled.diagnostics.map(({code}) => code)};
  transform?.(compiled.ir);
  return {ir: compiled.ir, codes: validateDeployIrV2Subset(compiled.ir).map(({code}) => code)};
}

export async function runProject(
  statements: readonly StatementSpec[],
  request: ServerRequest = {},
  transform?: (ir: DeployIrV2) => void,
  lock = MANIFEST_LOCK
): Promise<ServerOutcome> {
  const {ir, codes} = await compileProject(statements, transform, lock);
  if (codes.length > 0) return {compile: codes};
  const core = await loadGeneratedCore(ir);
  return outcome(await core.request(serverRequest(request)));
}

export function serverRequest(request: ServerRequest = {}): {method: string; url: string; bodyText?: string} {
  const search = new URLSearchParams(request.query ?? {}).toString();
  return {
    method: 'POST',
    url: `http://structured.test/${search === '' ? '' : `?${search}`}`,
    ...(request.body === undefined ? {} : {bodyText: request.body})
  };
}

export function outcome(response: {status: number; bodyText: string}): ServerOutcome {
  if (response.status === 200) return {value: response.bodyText};
  if (response.status === 422) {
    const body = JSON.parse(response.bodyText) as {error: {code: string}};
    // Runtime errors carry only the code: no name, path, or input value.
    if (Object.keys(body).length !== 1 || Object.keys(body.error).length !== 1) {
      throw new Error(`Unexpected error body: ${response.bodyText}`);
    }
    return {error: body.error.code};
  }
  throw new Error(`Unexpected response ${response.status}: ${response.bodyText}`);
}

/** The structural subset of the published browser extension these tests drive. */
export interface BrowserStructuredData {
  parseJson(args: {TEXT: unknown; NAME: unknown}, util: BrowserUtility): void;
  parseYaml(args: {TEXT: unknown; NAME: unknown}, util: BrowserUtility): void;
  setJsonAtPath(args: {NAME: unknown; PATH: unknown; VALUE: unknown}, util: BrowserUtility): void;
  deleteAtPath(args: {NAME: unknown; PATH: unknown}, util: BrowserUtility): void;
  deleteStructuredData(args: {NAME: unknown}, util: BrowserUtility): void;
  hasStructuredData(args: {NAME: unknown}, util: BrowserUtility): boolean;
  getJsonAtPath(args: {NAME: unknown; PATH: unknown}, util: BrowserUtility): string;
  getTextAtPath(args: {NAME: unknown; PATH: unknown}, util: BrowserUtility): string;
  hasPath(args: {NAME: unknown; PATH: unknown}, util: BrowserUtility): boolean;
  keysAtPath(args: {NAME: unknown; PATH: unknown}, util: BrowserUtility): string;
  lengthAtPath(args: {NAME: unknown; PATH: unknown}, util: BrowserUtility): number;
  toJson(args: {NAME: unknown}, util: BrowserUtility): string;
  forEachAtPath(args: {NAME: unknown; PATH: unknown; MAX: unknown}, util: BrowserUtility): void;
  currentKey(args: Record<string, never>, util: BrowserUtility): string;
  currentIndex(args: Record<string, never>, util: BrowserUtility): number;
  currentValueJson(args: Record<string, never>, util: BrowserUtility): string;
  currentJsonAtPath(args: {PATH: unknown}, util: BrowserUtility): string;
  currentTextAtPath(args: {PATH: unknown}, util: BrowserUtility): string;
}

export interface BrowserUtility {
  target: object;
  thread: object;
  stackFrame: Record<string, unknown>;
  startBranch(branch: number, isLoop: boolean): void;
}

/**
 * Creates the published browser extension (`@kubohiroya/turbowarp-structured-data/bundle-module`)
 * with the Scratch members it reads. Cast.toString is String, as in scratch-vm.
 */
export async function createBrowserStructuredData(runtime: object = {}): Promise<BrowserStructuredData> {
  const module = (await import('@kubohiroya/turbowarp-structured-data/bundle-module')) as unknown as {
    createExtension(scratch: unknown): BrowserStructuredData;
  };
  const flags = globalThis as {STRUCTURED_DATA_MVP?: unknown};
  const previous = flags.STRUCTURED_DATA_MVP;
  flags.STRUCTURED_DATA_MVP = true;
  try {
    return module.createExtension({
      Cast: {toString: String, toNumber: Number},
      BlockType: {},
      ArgumentType: {},
      translate: String,
      vm: {runtime: {on() {}, off() {}, ...runtime}}
    });
  } finally {
    if (previous === undefined) delete flags.STRUCTURED_DATA_MVP;
    else flags.STRUCTURED_DATA_MVP = previous;
  }
}

export function browserUtility(target: object = {}, thread: object = {}): BrowserUtility {
  return {target, thread, stackFrame: {}, startBranch() {}};
}

/** Runs browser calls in order and reports the first failure's code, as one server request would. */
export function browserOutcome(run: () => unknown): ServerOutcome {
  try {
    return {value: String(run())};
  } catch (error) {
    const code = (error as {code?: unknown}).code;
    if (typeof code !== 'string') throw error;
    return {error: code};
  }
}

/** A Structured Data block, with the setting for what it does when it fails. */
export const sd = (opcode: string, inputs: Record<string, InputSpec> = {}, onError?: string): ReporterSpec & StatementSpec => ({
  opcode: `${SD}${opcode}`,
  inputs,
  ...(onError === undefined ? {} : {onError})
});

/** Runs the project with the browser extension, as the VM does: inputs first, then the block. */
export async function runBrowser(statements: readonly StatementSpec[], request: ServerRequest = {}): Promise<ServerOutcome> {
  let stopped = false;
  const extension = (await createBrowserStructuredData({
    sequencer: {
      retireThread() {
        stopped = true;
      }
    }
  })) as unknown as Record<string, (args: Record<string, unknown>, util: unknown) => unknown>;
  const target = {};
  const thread = {};
  const notes = new Set<string>();
  let response: string | undefined;

  const call = (spec: ReporterSpec, args: Record<string, unknown>, frame: object) =>
    extension[`runBlock_${spec.opcode.slice(SD.length)}`]!({...args, ON_ERROR: spec.onError ?? 'continue'}, frame);
  const value = (spec: InputSpec): unknown => {
    if (typeof spec !== 'object') return String(spec);
    const args = inputs(spec);
    if (stopped) return '';
    if (spec.opcode === `${HTTP}queryParameter`) return request.query?.[String(args.NAME)] ?? '';
    if (spec.opcode === `${HTTP}currentRequestBody`) return request.body ?? '';
    if (spec.opcode === `${HTTP}listHandlerVariables`) return [...notes].join(',');
    return call(spec, args, browserUtility(target, thread));
  };
  const inputs = (spec: ReporterSpec) =>
    Object.fromEntries(Object.entries(spec.inputs ?? {}).map(([name, input]) => [name, stopped ? '' : value(input)]));
  const script = (specs: readonly StatementSpec[]) => {
    for (const spec of specs) {
      const args = inputs(spec);
      if (stopped) return;
      if (spec.opcode === `${HTTP}setHandlerVariable`) notes.add(String(args.NAME));
      else if (spec.opcode === `${HTTP}respondWithText`) response = String(args.BODY);
      else if (spec.substack === undefined) call(spec, args, browserUtility(target, thread));
      else {
        let entered = true;
        const frame = {...browserUtility(target, thread), startBranch: () => {entered = true;}};
        while (entered && !stopped) {
          entered = false;
          call(spec, args, frame);
          if (entered) script(spec.substack);
        }
      }
      if (stopped) return;
    }
  };
  script(statements);
  if (stopped) return {error: /^[A-Z_]+/u.exec(String(extension.lastError!({}, {})))![0]};
  return {value: response!};
}
