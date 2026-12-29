const HTML_TAGS = new Set([
    'a', 'article', 'body', 'button', 'code', 'dd', 'div', 'dl', 'dt', 'em', 'footer', 'form', 'h1', 'h2', 'h3', 'h4',
    'h5', 'h6', 'header', 'img', 'input', 'label', 'li', 'main', 'ol', 'p', 'pre', 'section', 'span', 'strong', 'table',
    'tbody', 'td', 'textarea', 'th', 'thead', 'tr', 'ul'
]);
const VOID_HTML_TAGS = new Set(['img', 'input']);
const HTML_ATTRIBUTE = /^[a-zA-Z_:][a-zA-Z0-9:_.-]*$/;
const URL_ATTRIBUTES = new Set(['action', 'cite', 'formaction', 'href', 'poster', 'src', 'xlink:href']);
const URL_LIST_ATTRIBUTES = new Set(['srcset']);
const SAFE_URL_SCHEMES = new Set(['http', 'https', 'mailto', 'tel']);
/** Blocks pass a node on by its handle, such as `html:1`. */
export class HtmlBuilder {
    constructor() {
        this.nodes = new Map();
        this.nextId = 1;
    }
    apply(operation, inputs) {
        const [first = '', second = '', third = ''] = inputs;
        if (operation === 'element')
            return this.element(first);
        if (operation === 'text')
            return this.text(first);
        if (operation === 'attribute')
            return this.setAttribute(first, second, third);
        if (operation === 'append')
            return this.append(first, second);
        if (operation === 'render')
            return this.render(first);
        return this.document(first, second);
    }
    element(name) {
        const tag = name.trim().toLowerCase();
        return this.add({ kind: 'element', tag: HTML_TAGS.has(tag) ? tag : 'div', attributes: new Map(), children: [] });
    }
    text(text) {
        return this.add({ kind: 'text', text });
    }
    setAttribute(handle, rawName, value) {
        const target = this.elementHandle(handle);
        const node = this.nodes.get(target);
        const name = rawName.trim();
        const normalizedName = name.toLowerCase();
        if (node?.kind === 'element' &&
            HTML_ATTRIBUTE.test(name) &&
            !normalizedName.startsWith('on') &&
            isSafeAttributeValue(normalizedName, value)) {
            node.attributes.set(name, value);
        }
        return target;
    }
    append(parentHandle, child) {
        const target = this.elementHandle(parentHandle);
        const parent = this.nodes.get(target);
        if (parent?.kind === 'element' &&
            this.nodes.has(child) &&
            target !== child &&
            !this.hasDescendant(child, target, new Set())) {
            parent.children.push(child);
        }
        return target;
    }
    render(handle) {
        const node = this.nodes.get(handle);
        if (!node)
            return '';
        if (node.kind === 'text')
            return escapeHtml(node.text);
        const attributes = [...node.attributes].map(([name, value]) => ` ${name}="${escapeHtml(value)}"`).join('');
        if (VOID_HTML_TAGS.has(node.tag))
            return `<${node.tag}${attributes}>`;
        return `<${node.tag}${attributes}>${node.children.map((child) => this.render(child)).join('')}</${node.tag}>`;
    }
    document(title, body) {
        return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title></head><body>${this.render(body)}</body></html>`;
    }
    add(node) {
        const handle = `html:${this.nextId}`;
        this.nextId += 1;
        this.nodes.set(handle, node);
        return handle;
    }
    /** Something that is not an element becomes a new one, so that a chain of blocks goes on. */
    elementHandle(handle) {
        return this.nodes.get(handle)?.kind === 'element' ? handle : this.element('div');
    }
    hasDescendant(handle, target, visited) {
        if (visited.has(handle))
            return false;
        visited.add(handle);
        const node = this.nodes.get(handle);
        if (node?.kind !== 'element')
            return false;
        return node.children.some((child) => child === target || this.hasDescendant(child, target, visited));
    }
}
function isSafeAttributeValue(name, value) {
    if (URL_LIST_ATTRIBUTES.has(name)) {
        return value.split(',').every((candidate) => isSafeUrl(candidate.trim().split(/\s+/, 1)[0] ?? ''));
    }
    return !URL_ATTRIBUTES.has(name) || isSafeUrl(value);
}
function isSafeUrl(value) {
    // Browsers ignore spaces and control characters in a scheme.
    const compact = [...value].filter((character) => !isControlOrSpace(character)).join('');
    const scheme = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(compact)?.[1]?.toLowerCase();
    return scheme === undefined || SAFE_URL_SCHEMES.has(scheme);
}
function isControlOrSpace(character) {
    const code = character.charCodeAt(0);
    return code <= 0x1f || code === 0x7f || /\s/.test(character);
}
function escapeHtml(value) {
    const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
    return value.replace(/[&<>"']/g, (character) => entities[character] ?? character);
}
//# sourceMappingURL=html-builder.js.map