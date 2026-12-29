/**
 * Builds HTML from blocks. Text and attribute values are always escaped, and tags, event handlers
 * and URLs that could run a script are left out.
 *
 * The extension and the generated server run this same code: the compiler copies the file into the
 * generated core, so it imports nothing.
 */
export type HtmlOperation = 'element' | 'text' | 'attribute' | 'append' | 'render' | 'document';
/** Blocks pass a node on by its handle, such as `html:1`. */
export declare class HtmlBuilder {
    private readonly nodes;
    private nextId;
    apply(operation: HtmlOperation, inputs: readonly string[]): string;
    element(name: string): string;
    text(text: string): string;
    setAttribute(handle: string, rawName: string, value: string): string;
    append(parentHandle: string, child: string): string;
    render(handle: string): string;
    document(title: string, body: string): string;
    private add;
    /** Something that is not an element becomes a new one, so that a chain of blocks goes on. */
    private elementHandle;
    private hasDescendant;
}
