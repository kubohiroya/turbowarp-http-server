import {fixedInputRegistration} from './fixed-input-editors.js';
import {extensionConfig} from './config';
import definitions from './block-definitions.json';
import {
  firstValue,
  isForbiddenResponseHeader,
  isValidHttpStatus,
  normalizeHeaderName,
  validateHeaderName,
  validateHeaderValue
} from './protocol';
import {compareHttpRoutes, matchHttpRoute, parseHttpRoute, type HttpRoute} from './http-routes.js';
import type {BridgeBody, BridgeRequestMessage, BridgeResponseMessage} from './protocol';

type BlockTypeName = 'COMMAND' | 'REPORTER' | 'BOOLEAN' | 'HAT';
type ArgumentTypeName = 'STRING' | 'NUMBER';

interface DefinitionArgument {
  type: ArgumentTypeName;
  defaultValue: string | number;
  menu?: string;
}

interface BlockDefinition {
  opcode: string;
  blockType: BlockTypeName;
  text: string;
  description: string;
  arguments: Record<string, DefinitionArgument>;
}

/** The part of a Scratch VM thread that tells which request a script serves and whether it still runs. */
interface ScratchThread {
  status: number;
  topBlock?: string;
  target?: {id: string; isOriginal?: boolean};
}

interface BlockUtility {
  thread?: ScratchThread;
}

const blockDefinitions = definitions.blocks as readonly BlockDefinition[];
const DEFAULT_SERVER_URL = 'ws://127.0.0.1:8787/ws';
const ALLOWED_HTML_TAGS = new Set([
  'a',
  'article',
  'body',
  'button',
  'code',
  'dd',
  'div',
  'dl',
  'dt',
  'em',
  'footer',
  'form',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'header',
  'img',
  'input',
  'label',
  'li',
  'main',
  'ol',
  'p',
  'pre',
  'section',
  'span',
  'strong',
  'table',
  'tbody',
  'td',
  'textarea',
  'th',
  'thead',
  'tr',
  'ul'
]);
const VOID_HTML_TAGS = new Set(['img', 'input']);
const VALID_ATTRIBUTE = /^[a-zA-Z_:][a-zA-Z0-9:_.-]*$/;
const VALID_MARKDOWN_LANGUAGE = /^[a-zA-Z0-9_+.-]*$/;
const HTTP_REQUEST_HAT = 'whenHttpRequestReceived';
const HTTP_ROUTE_HAT = 'whenHttpRouteRequested';
const HTTP_ROUTE_HAT_OPCODE = `${extensionConfig.id}_${HTTP_ROUTE_HAT}`;
const HTTP_REQUEST_HAT_OPCODE = `${extensionConfig.id}_${HTTP_REQUEST_HAT}`;
/** `Thread.STATUS_DONE` of the Scratch VM. */
const THREAD_DONE = 4;
const HANDLER_CHECK_INTERVAL_MS = 10;
/** Used when the bridge server is too old to say how long it waits. */
const DEFAULT_REQUEST_TIMEOUT_MS = 5_000;
const URL_ATTRIBUTES = new Set(['action', 'cite', 'formaction', 'href', 'poster', 'src', 'xlink:href']);
const URL_LIST_ATTRIBUTES = new Set(['srcset']);
const SAFE_URL_SCHEMES = new Set(['http', 'https', 'mailto', 'tel']);
const NAMED_BODY_KINDS = new Set(['structured', 'document', 'binary', 'asset']);
const NAMED_BODY_SCOPES = new Set(['target', 'project']);
const NAMED_BODY_REPRESENTATIONS = new Set(['json', 'yaml', 'html', 'markdown', 'raw']);

type HtmlNode = HtmlElementNode | HtmlTextNode;

interface HtmlElementNode {
  kind: 'element';
  tag: string;
  attributes: Record<string, string>;
  children: string[];
}

interface HtmlTextNode {
  kind: 'text';
  text: string;
}

interface ResponseBuilder {
  status: number;
  headers: Record<string, string[]>;
  body: BridgeBody;
  completed: boolean;
}

interface RequestContext {
  request: BridgeRequestMessage;
  response: ResponseBuilder;
  handlerVariables: Map<string, string | number>;
  expiry: ReturnType<typeof setTimeout>;
}

/** The request being served. Requests are served one at a time, in the order in which they arrive. */
interface ActiveRequest {
  id: string;
  /** Scripts started by the request hat. Empty when the project polls instead of using the hat. */
  threads: readonly ScratchThread[];
}

interface ThreadRequest {
  id: string;
  /** True for a script started by the request hat: it never moves on to another request by itself. */
  startedByHat: boolean;
}

/** A route hat that serves the request. */
interface RouteMatch {
  /** Identifies the script: the VM makes a new thread each time it starts one. */
  script: string;
  original: boolean;
  route: HttpRoute;
  parameters: Record<string, string>;
}

export class TurboWarpHttpServerExtension implements TurboWarpExtension {
  private readonly fixedInputs = fixedInputRegistration(typeof Scratch === 'undefined' ? undefined : Scratch);

  private serverUrl = DEFAULT_SERVER_URL;
  private socket: WebSocket | null = null;
  private lastReceivedMessage = '';
  private nextHandleId = 1;
  private readonly httpLogs: unknown[] = [];
  private readonly markdownBuilders = new Map<string, string[]>();
  private readonly htmlNodes = new Map<string, HtmlNode>();
  private readonly requestContexts = new Map<string, RequestContext>();
  private currentRequestContextId = '';
  private readonly waitingRequestIds: string[] = [];
  private activeRequest: ActiveRequest | null = null;
  private startingRequestId = '';
  private routeSearch: {request: BridgeRequestMessage; best: RouteMatch | null} | null = null;
  private startingRouteScript = '';
  private handlerCheck: ReturnType<typeof setTimeout> | null = null;
  private readonly threadRequests = new WeakMap<ScratchThread, ThreadRequest>();

  public dispose(): void {
    this.dropRequests();
    this.fixedInputs.dispose();
  }

  public getInfo(): Record<string, unknown> {
    this.fixedInputs.ensure(blockDefinitions.map(block => `${extensionConfig.id}_${block.opcode}`));
    return {
      id: extensionConfig.id,
      name: Scratch.translate(definitions.extensionName),
      docsURI: extensionConfig.docsURI,
      blockIconURI: extensionConfig.blockIconURI,
      blocks: blockDefinitions.map((block) => this.toScratchBlock(block)),
      menus: Object.fromEntries(Object.entries(definitions.menus).map(([id, {acceptReporters, items}]) => [
        id,
        {
          acceptReporters,
          items: items.map((item) => (typeof item === 'string' ? item : {text: Scratch.translate(item.text), value: item.value}))
        }
      ]))
    };
  }

  public setServerUrl(args: {URL: unknown}): void {
    this.serverUrl = Scratch.Cast.toString(args.URL).trim() || DEFAULT_SERVER_URL;
  }

  public connect(): void {
    if (this.isConnected()) return;

    this.disconnect();
    const socket = new WebSocket(this.serverUrl);
    this.socket = socket;

    socket.addEventListener('message', (event) => {
      this.lastReceivedMessage = this.stringifyMessage(event.data);
      this.recordLogMessage(this.lastReceivedMessage);
      this.receiveBridgeMessage(this.lastReceivedMessage);
    });
    const closed = (): void => {
      if (this.socket !== socket) return;
      this.socket = null;
      this.dropRequests();
    };
    socket.addEventListener('close', closed);
    socket.addEventListener('error', closed);
  }

  public disconnect(): void {
    this.socket?.close();
    this.socket = null;
    this.dropRequests();
  }

  public isConnected(): boolean {
    return this.socket?.readyState === WebSocket.OPEN;
  }

  public sendText(args: {MESSAGE: unknown}): void {
    if (!this.isConnected() || this.socket === null) return;
    this.socket.send(Scratch.Cast.toString(args.MESSAGE));
  }

  public lastMessage(): string {
    return this.lastReceivedMessage;
  }

  /** Runs once for each script when a request starts it, before the blocks under the hat run. */
  public whenHttpRequestReceived(_args?: unknown, util?: BlockUtility): boolean {
    if (this.startingRequestId === '') return false;
    if (util?.thread) this.threadRequests.set(util.thread, {id: this.startingRequestId, startedByHat: true});
    return true;
  }

  /** Runs twice for each script: first to find the scripts that serve the request, then to start one of them. */
  public whenHttpRouteRequested(args: {METHOD: unknown; PATH: unknown}, util?: BlockUtility): boolean {
    const thread = util?.thread;
    if (!thread) return false;
    const script = `${thread.target?.id ?? ''} ${thread.topBlock ?? ''}`;
    if (this.routeSearch) {
      const {request, best} = this.routeSearch;
      const route = parseHttpRoute(Scratch.Cast.toString(args.METHOD), Scratch.Cast.toString(args.PATH));
      const parameters = route && matchHttpRoute(route, request.method, request.path);
      if (route && parameters) {
        const found = {script, original: thread.target?.isOriginal !== false, route, parameters};
        if (!best || isBetterMatch(found, best)) this.routeSearch.best = found;
      }
      return false;
    }
    if (this.startingRequestId === '' || this.startingRouteScript !== script) return false;
    this.threadRequests.set(thread, {id: this.startingRequestId, startedByHat: true});
    return true;
  }

  public useHttpRequest(args: {ID: unknown}, util?: BlockUtility): void {
    const id = Scratch.Cast.toString(args.ID);
    if (!this.requestContexts.has(id)) return;
    const thread = util?.thread;
    if (thread) {
      const startedByHat = this.threadRequests.get(thread)?.startedByHat ?? false;
      this.threadRequests.set(thread, {id, startedByHat});
      if (startedByHat) return;
    }
    this.currentRequestContextId = id;
  }

  public currentRequestId(_args?: unknown, util?: BlockUtility): string {
    return this.currentContext(util)?.request.id ?? '';
  }

  public currentHttpMethod(_args?: unknown, util?: BlockUtility): string {
    return this.currentContext(util)?.request.method ?? '';
  }

  public currentRequestPath(_args?: unknown, util?: BlockUtility): string {
    return this.currentContext(util)?.request.path ?? '';
  }

  public currentRequestUrl(_args?: unknown, util?: BlockUtility): string {
    return this.currentContext(util)?.request.url ?? '';
  }

  public requestHeader(args: {NAME: unknown}, util?: BlockUtility): string {
    const name = normalizeHeaderName(Scratch.Cast.toString(args.NAME));
    return firstValue(this.currentContext(util)?.request.headers[name]);
  }

  public queryParameter(args: {NAME: unknown}, util?: BlockUtility): string {
    return firstValue(this.currentContext(util)?.request.query[Scratch.Cast.toString(args.NAME)]);
  }

  public pathParameter(args: {NAME: unknown}, util?: BlockUtility): string {
    return this.currentContext(util)?.request.pathParams[Scratch.Cast.toString(args.NAME)] ?? '';
  }

  public currentRequestBody(_args?: unknown, util?: BlockUtility): string {
    const body = this.currentContext(util)?.request.body;
    return body?.kind === 'text' ? body.text : '';
  }

  public currentRequestContentType(_args?: unknown, util?: BlockUtility): string {
    return this.requestHeader({NAME: 'content-type'}, util);
  }

  public currentRequestClientAddress(_args?: unknown, util?: BlockUtility): string {
    return this.currentContext(util)?.request.clientAddress ?? '';
  }

  public setHandlerVariable(args: {NAME: unknown; VALUE: unknown}, util?: BlockUtility): void {
    const context = this.mutableCurrentContext(util);
    if (!context) return;
    context.handlerVariables.set(Scratch.Cast.toString(args.NAME), Scratch.Cast.toString(args.VALUE));
  }

  public changeHandlerVariable(args: {NAME: unknown; AMOUNT: unknown}, util?: BlockUtility): void {
    const context = this.mutableCurrentContext(util);
    if (!context) return;
    const name = Scratch.Cast.toString(args.NAME);
    const current = Scratch.Cast.toNumber(context.handlerVariables.get(name) ?? '');
    context.handlerVariables.set(name, current + Scratch.Cast.toNumber(args.AMOUNT));
  }

  public handlerVariable(args: {NAME: unknown}, util?: BlockUtility): string | number {
    return this.currentContext(util)?.handlerVariables.get(Scratch.Cast.toString(args.NAME)) ?? '';
  }

  public handlerVariableExists(args: {NAME: unknown}, util?: BlockUtility): boolean {
    return this.currentContext(util)?.handlerVariables.has(Scratch.Cast.toString(args.NAME)) ?? false;
  }

  public deleteHandlerVariable(args: {NAME: unknown}, util?: BlockUtility): void {
    this.mutableCurrentContext(util)?.handlerVariables.delete(Scratch.Cast.toString(args.NAME));
  }

  public clearHandlerVariables(_args?: unknown, util?: BlockUtility): void {
    this.mutableCurrentContext(util)?.handlerVariables.clear();
  }

  public listHandlerVariables(_args?: unknown, util?: BlockUtility): string {
    return Array.from(this.currentContext(util)?.handlerVariables.keys() ?? []).join(',');
  }

  public currentAuthType(_args?: unknown, util?: BlockUtility): string {
    return this.currentContext(util)?.request.auth?.type ?? '';
  }

  public currentAuthenticatedUser(_args?: unknown, util?: BlockUtility): string {
    const auth = this.currentContext(util)?.request.auth;
    if (!auth) return '';
    if (typeof auth.username === 'string') return auth.username;
    const profile = auth.profile;
    return firstString(profile?.preferred_username, profile?.email, profile?.name, profile?.sub);
  }

  public currentAuthProvider(_args?: unknown, util?: BlockUtility): string {
    return this.currentContext(util)?.request.auth?.provider ?? '';
  }

  public currentAuthProfileJson(_args?: unknown, util?: BlockUtility): string {
    const profile = this.currentContext(util)?.request.auth?.profile;
    return profile ? JSON.stringify(profile) : '';
  }

  public authProfileField(args: {NAME: unknown}, util?: BlockUtility): string {
    const profile = this.currentContext(util)?.request.auth?.profile;
    const value = readProfileField(profile, Scratch.Cast.toString(args.NAME));
    return stringifyProfileValue(value);
  }

  public currentResponseStatus(_args?: unknown, util?: BlockUtility): number {
    return this.currentContext(util)?.response.status ?? 200;
  }

  public setHttpStatus(args: {STATUS: unknown}, util?: BlockUtility): void {
    const context = this.mutableCurrentContext(util);
    if (!context) return;
    const status = Math.trunc(Scratch.Cast.toNumber(args.STATUS));
    if (isValidHttpStatus(status)) context.response.status = status;
  }

  public setResponseHeader(args: {NAME: unknown; VALUE: unknown}, util?: BlockUtility): void {
    const context = this.mutableCurrentContext(util);
    if (!context) return;
    const name = normalizeHeaderName(Scratch.Cast.toString(args.NAME));
    const value = Scratch.Cast.toString(args.VALUE);
    if (
      validateHeaderName(name) &&
      validateHeaderValue(value) &&
      !isForbiddenResponseHeader(name)
    ) {
      context.response.headers[name] = [value];
    }
  }

  public removeResponseHeader(args: {NAME: unknown}, util?: BlockUtility): void {
    const context = this.mutableCurrentContext(util);
    if (!context) return;
    delete context.response.headers[normalizeHeaderName(Scratch.Cast.toString(args.NAME))];
  }

  public responseHeader(args: {NAME: unknown}, util?: BlockUtility): string {
    const name = normalizeHeaderName(Scratch.Cast.toString(args.NAME));
    return firstValue(this.currentContext(util)?.response.headers[name]);
  }

  public setResponseBody(args: {BODY: unknown}, util?: BlockUtility): void {
    const context = this.mutableCurrentContext(util);
    if (!context) return;
    context.response.body = {kind: 'text', text: Scratch.Cast.toString(args.BODY)};
  }

  public sendResponse(args: {BODY: unknown}, util?: BlockUtility): void {
    const context = this.mutableCurrentContext(util);
    if (!context) return;
    context.response.body = {kind: 'text', text: Scratch.Cast.toString(args.BODY)};
    this.completeResponse(context);
  }

  public respondWithText(args: {BODY: unknown}, util?: BlockUtility): void {
    this.setResponseHeader({NAME: 'content-type', VALUE: 'text/plain; charset=utf-8'}, util);
    this.sendResponse({BODY: args.BODY}, util);
  }

  public respondWithHtml(args: {BODY: unknown}, util?: BlockUtility): void {
    this.setResponseHeader({NAME: 'content-type', VALUE: 'text/html; charset=utf-8'}, util);
    this.sendResponse({BODY: args.BODY}, util);
  }

  public respondWithJson(args: {BODY: unknown}, util?: BlockUtility): void {
    this.setResponseHeader({NAME: 'content-type', VALUE: 'application/json; charset=utf-8'}, util);
    this.sendResponse({BODY: args.BODY}, util);
  }

  public respondWithNamedBody(args: {
    NAMESPACE: unknown;
    NAME: unknown;
    KIND: unknown;
    SCOPE: unknown;
    TARGET_ID: unknown;
    REPRESENTATION: unknown;
    MAX_BYTES: unknown;
  }, util?: BlockUtility): void {
    const context = this.mutableCurrentContext(util);
    if (!context) return;
    const kind = Scratch.Cast.toString(args.KIND).toLowerCase();
    const scope = Scratch.Cast.toString(args.SCOPE).toLowerCase();
    const representation = Scratch.Cast.toString(args.REPRESENTATION).toLowerCase();
    const maxBytes = Math.trunc(Scratch.Cast.toNumber(args.MAX_BYTES));
    if (
      !NAMED_BODY_KINDS.has(kind) ||
      !NAMED_BODY_SCOPES.has(scope) ||
      !NAMED_BODY_REPRESENTATIONS.has(representation) ||
      !Number.isSafeInteger(maxBytes) ||
      maxBytes < 1
    ) {
      context.response.body = {kind: 'unsupported', reason: 'invalid_named_body'};
      this.completeResponse(context);
      return;
    }
    context.response.body = {
      kind: 'named',
      reference: {
        namespace: Scratch.Cast.toString(args.NAMESPACE),
        name: Scratch.Cast.toString(args.NAME),
        kind: kind as 'structured' | 'document' | 'binary' | 'asset',
        scope: scope as 'target' | 'project'
      },
      representation: representation as 'json' | 'yaml' | 'html' | 'markdown' | 'raw',
      ...(scope === 'target' ? {targetId: Scratch.Cast.toString(args.TARGET_ID)} : {}),
      maxBytes
    };
    this.completeResponse(context);
  }

  public receiveBridgeRequestForTest(request: BridgeRequestMessage): void {
    this.acceptBridgeRequest(request);
  }

  public recordHttpLog(args: {ENTRY: unknown}): void {
    this.httpLogs.push(this.parseLogEntry(Scratch.Cast.toString(args.ENTRY)));
  }

  public clearHttpLogs(): void {
    this.httpLogs.length = 0;
  }

  public httpLogViewerHtml(): string {
    return this.renderLogViewer(this.httpLogs);
  }

  public httpLogViewerHtmlFromJson(args: {LOGS: unknown}): string {
    return this.renderLogViewer(this.parseLogArray(Scratch.Cast.toString(args.LOGS)));
  }

  public newMarkdownDocument(): string {
    const handle = this.nextHandle('md');
    this.markdownBuilders.set(handle, []);
    return handle;
  }

  public markdownHeading(args: {DOC: unknown; LEVEL: unknown; TEXT: unknown}): string {
    const handle = this.ensureMarkdownHandle(args.DOC);
    const level = Math.min(6, Math.max(1, Math.trunc(Scratch.Cast.toNumber(args.LEVEL))));
    this.markdownBuilders.get(handle)?.push(`${'#'.repeat(level)} ${escapeMarkdownLine(Scratch.Cast.toString(args.TEXT))}`);
    return handle;
  }

  public markdownParagraph(args: {DOC: unknown; TEXT: unknown}): string {
    const handle = this.ensureMarkdownHandle(args.DOC);
    this.markdownBuilders.get(handle)?.push(escapeMarkdownParagraph(Scratch.Cast.toString(args.TEXT)));
    return handle;
  }

  public markdownBullet(args: {DOC: unknown; TEXT: unknown}): string {
    const handle = this.ensureMarkdownHandle(args.DOC);
    this.markdownBuilders.get(handle)?.push(`- ${escapeMarkdownLine(Scratch.Cast.toString(args.TEXT))}`);
    return handle;
  }

  public markdownCodeBlock(args: {DOC: unknown; CODE: unknown; LANG: unknown}): string {
    const handle = this.ensureMarkdownHandle(args.DOC);
    const language = Scratch.Cast.toString(args.LANG).trim();
    const safeLanguage = VALID_MARKDOWN_LANGUAGE.test(language) ? language : '';
    const code = Scratch.Cast.toString(args.CODE).replace(/```/g, '`\\`\\`');
    this.markdownBuilders.get(handle)?.push(`\`\`\`${safeLanguage}\n${code}\n\`\`\``);
    return handle;
  }

  public renderMarkdown(args: {DOC: unknown}): string {
    return this.markdownBuilders.get(Scratch.Cast.toString(args.DOC))?.join('\n\n') ?? '';
  }

  public newHtmlElement(args: {TAG: unknown}): string {
    const tag = normalizeHtmlTag(Scratch.Cast.toString(args.TAG));
    const handle = this.nextHandle('html');
    this.htmlNodes.set(handle, {kind: 'element', tag, attributes: {}, children: []});
    return handle;
  }

  public htmlText(args: {TEXT: unknown}): string {
    const handle = this.nextHandle('html');
    this.htmlNodes.set(handle, {kind: 'text', text: Scratch.Cast.toString(args.TEXT)});
    return handle;
  }

  public htmlSetAttribute(args: {NODE: unknown; NAME: unknown; VALUE: unknown}): string {
    const handle = this.ensureHtmlElementHandle(args.NODE);
    const node = this.htmlNodes.get(handle);
    const name = Scratch.Cast.toString(args.NAME).trim();
    const normalizedName = name.toLowerCase();
    const value = Scratch.Cast.toString(args.VALUE);
    if (
      node?.kind === 'element' &&
      VALID_ATTRIBUTE.test(name) &&
      !normalizedName.startsWith('on') &&
      isSafeAttributeValue(normalizedName, value)
    ) {
      node.attributes[name] = value;
    }
    return handle;
  }

  public htmlAppendChild(args: {PARENT: unknown; CHILD: unknown}): string {
    const parentHandle = this.ensureHtmlElementHandle(args.PARENT);
    const childHandle = Scratch.Cast.toString(args.CHILD);
    const parent = this.htmlNodes.get(parentHandle);
    if (
      parent?.kind === 'element' &&
      this.htmlNodes.has(childHandle) &&
      parentHandle !== childHandle &&
      !this.hasHtmlDescendant(childHandle, parentHandle, new Set())
    ) {
      parent.children.push(childHandle);
    }
    return parentHandle;
  }

  public renderHtml(args: {NODE: unknown}): string {
    return this.renderHtmlNode(Scratch.Cast.toString(args.NODE), new Set());
  }

  public renderHtmlDocument(args: {TITLE: unknown; BODY: unknown}): string {
    const title = escapeHtml(Scratch.Cast.toString(args.TITLE));
    return `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title></head><body>${this.renderHtmlNode(
      Scratch.Cast.toString(args.BODY),
      new Set()
    )}</body></html>`;
  }

  private stringifyMessage(message: unknown): string {
    if (typeof message === 'string') return message;
    if (message instanceof ArrayBuffer) return new TextDecoder().decode(message);
    return String(message);
  }

  private receiveBridgeMessage(message: string): void {
    try {
      const parsed = JSON.parse(message) as Partial<BridgeRequestMessage>;
      if (parsed.type === 'request' && typeof parsed.id === 'string') {
        this.acceptBridgeRequest(parsed as BridgeRequestMessage);
      }
    } catch {
      return;
    }
  }

  private acceptBridgeRequest(request: BridgeRequestMessage): void {
    const normalizedRequest: BridgeRequestMessage = {
      ...request,
      headers: normalizeHeaderRecord(request.headers),
      query: normalizeValueRecord(request.query),
      pathParams: normalizePathParams(request.pathParams)
    };
    const auth = normalizeAuthContext(request.auth);
    if (auth) normalizedRequest.auth = auth;
    const timeoutMs = request.timeoutMs;
    this.requestContexts.set(request.id, {
      request: normalizedRequest,
      response: {
        status: 200,
        headers: {},
        body: {kind: 'empty'},
        completed: false
      },
      handlerVariables: new Map(),
      expiry: setTimeout(() => this.expireRequest(request.id, timeoutMs !== undefined), timeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS)
    });
    this.waitingRequestIds.push(request.id);
    this.serveNextRequest();
  }

  private currentContext(util?: BlockUtility): RequestContext | undefined {
    const selected = util?.thread && this.threadRequests.get(util.thread);
    if (selected) {
      const context = this.requestContexts.get(selected.id);
      if (context || selected.startedByHat) return context;
    }
    return this.requestContexts.get(this.currentRequestContextId);
  }

  private mutableCurrentContext(util?: BlockUtility): RequestContext | undefined {
    const context = this.currentContext(util);
    return context && !context.response.completed ? context : undefined;
  }

  private completeResponse(context: RequestContext): void {
    if (context.response.completed) return;
    context.response.completed = true;
    const message: BridgeResponseMessage = {
      type: 'response',
      id: context.request.id,
      status: context.response.status,
      headers: context.response.headers,
      body: context.response.body
    };
    this.socket?.send(JSON.stringify(message));
    this.forgetRequest(context.request.id);
    // Not at once: a script that answers twice must not answer the next request by mistake.
    this.scheduleHandlerCheck(0);
  }

  private scheduleHandlerCheck(delayMs: number): void {
    if (this.handlerCheck !== null) clearTimeout(this.handlerCheck);
    this.handlerCheck = setTimeout(() => this.serveNextRequest(), delayMs);
  }

  /** Starts the oldest waiting request once the scripts of the previous one have finished. */
  private serveNextRequest(): void {
    if (this.handlerCheck !== null) {
      clearTimeout(this.handlerCheck);
      this.handlerCheck = null;
    }
    const active = this.activeRequest;
    if (active) {
      const context = this.requestContexts.get(active.id);
      if (active.threads.some((thread) => thread.status !== THREAD_DONE)) {
        this.scheduleHandlerCheck(HANDLER_CHECK_INTERVAL_MS);
        return;
      }
      if (context) {
        // Without the hat, a script that polls answers whenever it is ready.
        if (active.threads.length === 0) return;
        // Every hat script ended without answering, so nothing in the project serves this request.
        context.response.status = 404;
        context.response.headers = {'content-type': ['application/json; charset=utf-8']};
        context.response.body = {kind: 'text', text: JSON.stringify({error: 'not_handled'})};
        this.completeResponse(context);
        return;
      }
      this.activeRequest = null;
    }

    const id = this.waitingRequestIds.shift();
    if (id === undefined) return;
    this.currentRequestContextId = id;
    this.startingRequestId = id;
    let threads: readonly ScratchThread[] = [];
    try {
      threads = this.startHandlers(id);
    } finally {
      this.startingRequestId = '';
    }
    this.activeRequest = {id, threads};
    if (threads.length > 0) {
      this.scheduleHandlerCheck(HANDLER_CHECK_INTERVAL_MS);
    }
  }

  /** Starts the route hat that fits the request best. Without one, starts every hat that takes all requests. */
  private startHandlers(id: string): readonly ScratchThread[] {
    const startHats = (opcode: string): readonly ScratchThread[] => Scratch.vm?.runtime?.startHats?.(opcode) ?? [];
    const context = this.requestContexts.get(id);
    if (!context) return [];
    const search: NonNullable<typeof this.routeSearch> = {request: context.request, best: null};
    let candidates: readonly ScratchThread[];
    this.routeSearch = search;
    try {
      candidates = startHats(HTTP_ROUTE_HAT_OPCODE);
    } finally {
      this.routeSearch = null;
    }
    if (search.best) {
      context.request.pathParams = {...context.request.pathParams, ...search.best.parameters};
      this.startingRouteScript = search.best.script;
      try {
        return startHats(HTTP_ROUTE_HAT_OPCODE);
      } finally {
        this.startingRouteScript = '';
      }
    }
    const threads = startHats(HTTP_REQUEST_HAT_OPCODE);
    // The candidates have ended: a project that has only route hats answers 404 at once.
    return threads.length > 0 ? threads : candidates;
  }

  /**
   * Gives up on a request that the server has stopped waiting for, so that it does not hold up the others.
   * When the server did not say how long it waits, the request can still be answered.
   */
  private expireRequest(id: string, serverGaveUp: boolean): void {
    if (serverGaveUp) this.forgetRequest(id);
    else this.stopWaitingFor(id);
    // The next request restarts scripts that are still running.
    if (this.activeRequest?.id === id) this.activeRequest = null;
    this.serveNextRequest();
  }

  private forgetRequest(id: string): void {
    const context = this.requestContexts.get(id);
    if (!context) return;
    clearTimeout(context.expiry);
    this.requestContexts.delete(id);
    this.stopWaitingFor(id);
    if (this.currentRequestContextId === id) this.currentRequestContextId = this.activeRequest?.id ?? '';
  }

  private stopWaitingFor(id: string): void {
    const index = this.waitingRequestIds.indexOf(id);
    if (index >= 0) this.waitingRequestIds.splice(index, 1);
  }

  private dropRequests(): void {
    for (const context of this.requestContexts.values()) clearTimeout(context.expiry);
    if (this.handlerCheck !== null) clearTimeout(this.handlerCheck);
    this.requestContexts.clear();
    this.waitingRequestIds.length = 0;
    this.activeRequest = null;
    this.handlerCheck = null;
    this.currentRequestContextId = '';
  }

  private recordLogMessage(message: string): void {
    const parsed = this.parseLogEntry(message);
    if (isLogLike(parsed)) this.httpLogs.push(parsed);
  }

  private parseLogEntry(value: string): unknown {
    try {
      return JSON.parse(value);
    } catch {
      return {message: value};
    }
  }

  private parseLogArray(value: string): unknown[] {
    const parsed = this.parseLogEntry(value);
    return Array.isArray(parsed) ? parsed : [parsed];
  }

  private renderLogViewer(logs: readonly unknown[]): string {
    const data = JSON.stringify(logs).replace(/</g, '\\u003c');
    return `<!doctype html><html><head><meta charset="utf-8"><title>HTTP Logs</title><style>
body{margin:0;font:13px ui-monospace,SFMono-Regular,Menlo,monospace;background:#0f172a;color:#e5e7eb}
header{height:44px;display:flex;align-items:center;padding:0 16px;background:#111827;border-bottom:1px solid #334155}
#viewport{height:calc(100vh - 45px);overflow:auto;position:relative}
#spacer{width:1px}.row{position:absolute;left:0;right:0;height:32px;display:grid;grid-template-columns:72px 84px 1fr;gap:10px;align-items:center;padding:0 12px;border-bottom:1px solid #1f2937;box-sizing:border-box;white-space:nowrap}
.status{color:#93c5fd}.method{color:#86efac}.path{overflow:hidden;text-overflow:ellipsis}
</style></head><body><header>HTTP logs <span id="count"></span></header><div id="viewport"><div id="spacer"></div><div id="rows"></div></div><script>
const logs=${data};const rowHeight=32;const viewport=document.getElementById('viewport');const spacer=document.getElementById('spacer');const rows=document.getElementById('rows');document.getElementById('count').textContent='('+logs.length+')';spacer.style.height=(logs.length*rowHeight)+'px';
function text(v){return v==null?'':String(v)}function render(){const top=viewport.scrollTop;const first=Math.max(0,Math.floor(top/rowHeight)-8);const visible=Math.ceil(viewport.clientHeight/rowHeight)+16;const last=Math.min(logs.length,first+visible);let html='';for(let i=first;i<last;i++){const log=logs[i]||{};const method=text(log.method||log.event||'LOG');const status=text(log.status||'');const path=text(log.path||log.resourceName||log.message||JSON.stringify(log));html+='<div class="row" style="transform:translateY('+(i*rowHeight)+'px)"><span class="method">'+escapeHtml(method)+'</span><span class="status">'+escapeHtml(status)+'</span><span class="path">'+escapeHtml(path)+'</span></div>'}rows.innerHTML=html}
function escapeHtml(value){return value.replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]))}viewport.addEventListener('scroll',render);render();
</script></body></html>`;
  }

  private ensureMarkdownHandle(value: unknown): string {
    const handle = Scratch.Cast.toString(value);
    if (this.markdownBuilders.has(handle)) return handle;
    const next = this.newMarkdownDocument();
    return next;
  }

  private ensureHtmlElementHandle(value: unknown): string {
    const handle = Scratch.Cast.toString(value);
    const node = this.htmlNodes.get(handle);
    if (node?.kind === 'element') return handle;
    return this.newHtmlElement({TAG: 'div'});
  }

  private renderHtmlNode(handle: string, visiting: Set<string>): string {
    if (visiting.has(handle)) return '';
    const node = this.htmlNodes.get(handle);
    if (!node) return '';
    if (node.kind === 'text') return escapeHtml(node.text);
    visiting.add(handle);
    const attributes = Object.entries(node.attributes)
      .map(([name, value]) => ` ${name}="${escapeHtml(value)}"`)
      .join('');
    if (VOID_HTML_TAGS.has(node.tag)) {
      visiting.delete(handle);
      return `<${node.tag}${attributes}>`;
    }
    const children = node.children.map((child) => this.renderHtmlNode(child, visiting)).join('');
    visiting.delete(handle);
    return `<${node.tag}${attributes}>${children}</${node.tag}>`;
  }

  private hasHtmlDescendant(handle: string, targetHandle: string, visited: Set<string>): boolean {
    if (visited.has(handle)) return false;
    visited.add(handle);
    const node = this.htmlNodes.get(handle);
    if (node?.kind !== 'element') return false;
    return node.children.some(
      (child) => child === targetHandle || this.hasHtmlDescendant(child, targetHandle, visited)
    );
  }

  private nextHandle(prefix: 'md' | 'html'): string {
    const handle = `${prefix}:${this.nextHandleId}`;
    this.nextHandleId += 1;
    return handle;
  }

  private toScratchBlock(block: BlockDefinition): Record<string, unknown> {
    return {
      opcode: block.opcode,
      blockType: Scratch.BlockType[block.blockType],
      text: Scratch.translate(block.text),
      // The VM would otherwise run the hat on every frame and only react when its value turns true.
      ...(block.blockType === 'HAT' ? {isEdgeActivated: false, shouldRestartExistingThreads: true} : {}),
      arguments: Object.fromEntries(
        Object.entries(block.arguments).map(([name, argument]) => [
          name,
          {
            type: Scratch.ArgumentType[argument.type],
            defaultValue: argument.defaultValue,
            ...(argument.menu === undefined ? {} : {menu: argument.menu})
          }
        ])
      )
    };
  }
}

/** A sprite comes before its clones: they have the same scripts, and one answer is enough. */
function isBetterMatch(found: RouteMatch, best: RouteMatch): boolean {
  const difference = compareHttpRoutes(found.route, best.route);
  return difference < 0 || (difference === 0 && found.original && !best.original);
}

function isLogLike(value: unknown): boolean {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizeHeaderRecord(headers: Record<string, string[]>): Record<string, string[]> {
  const normalized: Record<string, string[]> = {};
  for (const [name, values] of Object.entries(headers ?? {})) {
    normalized[normalizeHeaderName(name)] = values.map((value) => String(value));
  }
  return normalized;
}

function normalizeValueRecord(values: Record<string, string[]>): Record<string, string[]> {
  const normalized: Record<string, string[]> = {};
  for (const [name, items] of Object.entries(values ?? {})) {
    normalized[name] = items.map((value) => String(value));
  }
  return normalized;
}

function normalizePathParams(values: Record<string, string>): Record<string, string> {
  const normalized: Record<string, string> = {};
  for (const [name, value] of Object.entries(values ?? {})) {
    normalized[name] = String(value);
  }
  return normalized;
}

function normalizeAuthContext(auth: BridgeRequestMessage['auth']): BridgeRequestMessage['auth'] {
  if (typeof auth !== 'object' || auth === null || Array.isArray(auth)) return undefined;
  const type = typeof auth.type === 'string' ? auth.type : '';
  if (!type) return undefined;
  const normalized: NonNullable<BridgeRequestMessage['auth']> = {type};
  if (typeof auth.username === 'string') normalized.username = auth.username;
  if (typeof auth.provider === 'string') normalized.provider = auth.provider;
  if (isPlainRecord(auth.profile)) normalized.profile = normalizeProfile(auth.profile);
  return normalized;
}

function normalizeProfile(profile: Record<string, unknown>): Record<string, unknown> {
  return JSON.parse(JSON.stringify(profile)) as Record<string, unknown>;
}

function readProfileField(profile: Record<string, unknown> | undefined, path: string): unknown {
  if (!profile) return undefined;
  const segments = path.split('.').map((segment) => segment.trim()).filter(Boolean);
  if (segments.length === 0) return undefined;
  let value: unknown = profile;
  for (const segment of segments) {
    if (!isPlainRecord(value)) return undefined;
    value = value[segment];
  }
  return value;
}

function stringifyProfileValue(value: unknown): string {
  if (value === undefined || value === null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return JSON.stringify(value);
}

function firstString(...values: unknown[]): string {
  return values.find((value): value is string => typeof value === 'string') ?? '';
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function escapeMarkdownLine(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/([`*_#[\]])/g, '\\$1').replace(/\r?\n/g, ' ');
}

function escapeMarkdownParagraph(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/([`*_#[\]])/g, '\\$1');
}

function normalizeHtmlTag(value: string): string {
  const tag = value.trim().toLowerCase();
  return ALLOWED_HTML_TAGS.has(tag) ? tag : 'div';
}

function isSafeAttributeValue(name: string, value: string): boolean {
  if (URL_LIST_ATTRIBUTES.has(name)) return isSafeUrlList(value);
  if (URL_ATTRIBUTES.has(name)) return isSafeUrl(value);
  return true;
}

function isSafeUrlList(value: string): boolean {
  return value
    .split(',')
    .map((candidate) => candidate.trim().split(/\s+/, 1)[0] ?? '')
    .every((url) => isSafeUrl(url));
}

function isSafeUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  const normalized = stripUrlSchemeSeparators(trimmed);
  const scheme = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(normalized)?.[1]?.toLowerCase();
  return scheme === undefined || SAFE_URL_SCHEMES.has(scheme);
}

function stripUrlSchemeSeparators(value: string): string {
  let result = '';
  for (const character of value) {
    const code = character.charCodeAt(0);
    if (code <= 0x1f || code === 0x7f || /\s/.test(character)) continue;
    result += character;
  }
  return result;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    if (character === '&') return '&amp;';
    if (character === '<') return '&lt;';
    if (character === '>') return '&gt;';
    if (character === '"') return '&quot;';
    return '&#39;';
  });
}
