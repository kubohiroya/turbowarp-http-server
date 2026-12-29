/**
 * Builds HTML from blocks. Text and attribute values are always escaped, and tags, event handlers
 * and URLs that could run a script are left out.
 *
 * The extension and the generated server run this same code: the compiler copies the file into the
 * generated core, so it imports nothing.
 */
export type HtmlOperation = 'element' | 'text' | 'attribute' | 'append' | 'render' | 'document';

type HtmlNode =
  | {kind: 'element'; tag: string; attributes: Map<string, string>; children: string[]}
  | {kind: 'text'; text: string};

const HTML_TAGS: ReadonlySet<string> = new Set([
  'a', 'article', 'body', 'button', 'code', 'dd', 'div', 'dl', 'dt', 'em', 'footer', 'form', 'h1', 'h2', 'h3', 'h4',
  'h5', 'h6', 'header', 'img', 'input', 'label', 'li', 'main', 'ol', 'p', 'pre', 'section', 'span', 'strong', 'table',
  'tbody', 'td', 'textarea', 'th', 'thead', 'tr', 'ul'
]);
const VOID_HTML_TAGS: ReadonlySet<string> = new Set(['img', 'input']);
const HTML_ATTRIBUTE = /^[a-zA-Z_:][a-zA-Z0-9:_.-]*$/;
const URL_ATTRIBUTES: ReadonlySet<string> = new Set(['action', 'cite', 'formaction', 'href', 'poster', 'src', 'xlink:href']);
const URL_LIST_ATTRIBUTES: ReadonlySet<string> = new Set(['srcset']);
const SAFE_URL_SCHEMES: ReadonlySet<string> = new Set(['http', 'https', 'mailto', 'tel']);

/** Blocks pass a node on by its handle, such as `html:1`. */
export class HtmlBuilder {
  private readonly nodes = new Map<string, HtmlNode>();
  private nextId = 1;

  public apply(operation: HtmlOperation, inputs: readonly string[]): string {
    const [first = '', second = '', third = ''] = inputs;
    if (operation === 'element') return this.element(first);
    if (operation === 'text') return this.text(first);
    if (operation === 'attribute') return this.setAttribute(first, second, third);
    if (operation === 'append') return this.append(first, second);
    if (operation === 'render') return this.render(first);
    return this.document(first, second);
  }

  public element(name: string): string {
    const tag = name.trim().toLowerCase();
    return this.add({kind: 'element', tag: HTML_TAGS.has(tag) ? tag : 'div', attributes: new Map(), children: []});
  }

  public text(text: string): string {
    return this.add({kind: 'text', text});
  }

  public setAttribute(handle: string, rawName: string, value: string): string {
    const target = this.elementHandle(handle);
    const node = this.nodes.get(target);
    const name = rawName.trim();
    const normalizedName = name.toLowerCase();
    if (
      node?.kind === 'element' &&
      HTML_ATTRIBUTE.test(name) &&
      !normalizedName.startsWith('on') &&
      isSafeAttributeValue(normalizedName, value)
    ) {
      node.attributes.set(name, value);
    }
    return target;
  }

  public append(parentHandle: string, child: string): string {
    const target = this.elementHandle(parentHandle);
    const parent = this.nodes.get(target);
    if (
      parent?.kind === 'element' &&
      this.nodes.has(child) &&
      target !== child &&
      !this.hasDescendant(child, target, new Set())
    ) {
      parent.children.push(child);
    }
    return target;
  }

  public render(handle: string): string {
    const node = this.nodes.get(handle);
    if (!node) return '';
    if (node.kind === 'text') return escapeHtml(node.text);
    const attributes = [...node.attributes].map(([name, value]) => ` ${name}="${escapeHtml(value)}"`).join('');
    if (VOID_HTML_TAGS.has(node.tag)) return `<${node.tag}${attributes}>`;
    return `<${node.tag}${attributes}>${node.children.map((child) => this.render(child)).join('')}</${node.tag}>`;
  }

  public document(title: string, body: string): string {
    return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title></head><body>${this.render(body)}</body></html>`;
  }

  private add(node: HtmlNode): string {
    const handle = `html:${this.nextId}`;
    this.nextId += 1;
    this.nodes.set(handle, node);
    return handle;
  }

  /** Something that is not an element becomes a new one, so that a chain of blocks goes on. */
  private elementHandle(handle: string): string {
    return this.nodes.get(handle)?.kind === 'element' ? handle : this.element('div');
  }

  private hasDescendant(handle: string, target: string, visited: Set<string>): boolean {
    if (visited.has(handle)) return false;
    visited.add(handle);
    const node = this.nodes.get(handle);
    if (node?.kind !== 'element') return false;
    return node.children.some((child) => child === target || this.hasDescendant(child, target, visited));
  }
}

function isSafeAttributeValue(name: string, value: string): boolean {
  if (URL_LIST_ATTRIBUTES.has(name)) {
    return value.split(',').every((candidate) => isSafeUrl(candidate.trim().split(/\s+/, 1)[0] ?? ''));
  }
  return !URL_ATTRIBUTES.has(name) || isSafeUrl(value);
}

function isSafeUrl(value: string): boolean {
  // Browsers ignore spaces and control characters in a scheme.
  const compact = [...value].filter((character) => !isControlOrSpace(character)).join('');
  const scheme = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(compact)?.[1]?.toLowerCase();
  return scheme === undefined || SAFE_URL_SCHEMES.has(scheme);
}

function isControlOrSpace(character: string): boolean {
  const code = character.charCodeAt(0);
  return code <= 0x1f || code === 0x7f || /\s/.test(character);
}

function escapeHtml(value: string): string {
  const entities: Readonly<Record<string, string>> = {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'};
  return value.replace(/[&<>"']/g, (character) => entities[character] ?? character);
}
