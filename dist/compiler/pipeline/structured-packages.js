/**
 * The packages Structured Data itself reads YAML and checks schemas with. A generated project depends
 * on one only when its IR needs it, and runs the same implementation as the browser.
 */
export const STRUCTURED_YAML_PACKAGE = { name: '@kubohiroya/turbowarp-yaml-json', range: '^0.14.0' };
export const STRUCTURED_SCHEMA_PACKAGE = { name: '@kubohiroya/turbowarp-named-functions', range: '>=0.24.2 <0.30.0' };
export function structuredPackages(ir) {
    const used = { yaml: false, schema: false };
    const visit = (node) => {
        if (typeof node !== 'object' || node === null)
            return;
        const { kind, format } = node;
        // The value of a literal is data of the project, whatever it looks like.
        if (kind === 'literal')
            return;
        if (kind === 'yaml-stringify' || (kind === 'structured-decode' && format === 'yaml'))
            used.yaml = true;
        // Without one of these no schema is ever registered, so nothing is checked against one.
        if (kind === 'schema-define' || kind === 'schema-commit')
            used.schema = true;
        for (const child of Object.values(node))
            visit(child);
    };
    for (const route of ir.routes)
        visit(route.body);
    return used;
}
export function structuredDependencies({ yaml, schema }) {
    return Object.fromEntries([...(schema ? [STRUCTURED_SCHEMA_PACKAGE] : []), ...(yaml ? [STRUCTURED_YAML_PACKAGE] : [])].map(({ name, range }) => [name, range]));
}
//# sourceMappingURL=structured-packages.js.map