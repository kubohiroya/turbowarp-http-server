import { validateSchemaDefinition } from '@kubohiroya/turbowarp-named-functions/composition';
import { IrRuntimeError } from '../runtime/error.js';
import { parseApplicationJson, STRUCTURED_DATA_HTTP_STATUS } from './runtime.js';
/**
 * What Structured Data accepts for a schema's identity and for the inputs of its schema blocks. The
 * generated core applies the same rules at run time.
 */
export const STRUCTURED_SCHEMA_ID_PATTERN = /^[a-z][a-z0-9.-]{0,127}$/u;
/** A complete Semantic Version. */
export const STRUCTURED_SCHEMA_VERSION_PATTERN = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[A-Za-z-][\dA-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][\dA-Za-z-]*))*))?(?:\+([\dA-Za-z-]+(?:\.[\dA-Za-z-]+)*))?$/u;
export const STRUCTURED_SCHEMA_PROPERTY_TYPES = [
    'object', 'array', 'string', 'number', 'integer', 'boolean', 'null'
];
/** Throws INVALID_SCHEMA for text that `define schema` refuses, for whatever reason. */
export function assertStructuredSchemaText(text) {
    try {
        validateSchemaDefinition(parseApplicationJson(text), 'schema');
    }
    catch {
        throw new IrRuntimeError('INVALID_SCHEMA', 'Schema is not a supported JSON Schema document.', STRUCTURED_DATA_HTTP_STATUS);
    }
}
//# sourceMappingURL=schema.js.map