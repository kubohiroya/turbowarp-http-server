import type { DeployIrV2 } from '../ir-v2/types.js';
/**
 * The packages Structured Data itself reads YAML and checks schemas with. A generated project depends
 * on one only when its IR needs it, and runs the same implementation as the browser.
 */
export declare const STRUCTURED_YAML_PACKAGE: {
    readonly name: "@kubohiroya/turbowarp-yaml-json";
    readonly range: "^0.14.0";
};
export declare const STRUCTURED_SCHEMA_PACKAGE: {
    readonly name: "@kubohiroya/turbowarp-named-functions";
    readonly range: ">=0.24.2 <0.30.0";
};
export interface StructuredPackages {
    yaml: boolean;
    schema: boolean;
}
export declare function structuredPackages(ir: DeployIrV2): StructuredPackages;
export declare function structuredDependencies({ yaml, schema }: StructuredPackages): Record<string, string>;
