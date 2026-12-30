import type {DeployIrV2} from '../ir-v2/types.js';

/**
 * The packages Structured Data itself reads YAML and checks schemas with. A generated project depends
 * on one only when its IR needs it, and runs the same implementation as the browser.
 */
export const STRUCTURED_YAML_PACKAGE = {name: '@kubohiroya/turbowarp-yaml-json', range: '^0.14.0'} as const;
export const STRUCTURED_SCHEMA_PACKAGE = {name: '@kubohiroya/turbowarp-named-functions', range: '>=0.24.2 <0.29.0'} as const;

export interface StructuredPackages {
  yaml: boolean;
  schema: boolean;
}

export function structuredPackages(ir: DeployIrV2): StructuredPackages {
  const used: StructuredPackages = {yaml: false, schema: false};
  const visit = (node: unknown): void => {
    if (typeof node !== 'object' || node === null) return;
    const {kind, format} = node as {kind?: unknown; format?: unknown};
    // The value of a literal is data of the project, whatever it looks like.
    if (kind === 'literal') return;
    if (kind === 'yaml-stringify' || (kind === 'structured-decode' && format === 'yaml')) used.yaml = true;
    // Without one of these no schema is ever registered, so nothing is checked against one.
    if (kind === 'schema-define' || kind === 'schema-commit') used.schema = true;
    for (const child of Object.values(node)) visit(child);
  };
  for (const route of ir.routes) visit(route.body);
  return used;
}

export function structuredDependencies({yaml, schema}: StructuredPackages): Record<string, string> {
  return Object.fromEntries(
    [...(schema ? [STRUCTURED_SCHEMA_PACKAGE] : []), ...(yaml ? [STRUCTURED_YAML_PACKAGE] : [])].map(({name, range}) => [name, range])
  );
}
