/**
 * What Structured Data accepts for a schema's identity and for the inputs of its schema blocks. The
 * generated core applies the same rules at run time.
 */
export declare const STRUCTURED_SCHEMA_ID_PATTERN: RegExp;
/** A complete Semantic Version. */
export declare const STRUCTURED_SCHEMA_VERSION_PATTERN: RegExp;
export declare const STRUCTURED_SCHEMA_PROPERTY_TYPES: readonly ["object", "array", "string", "number", "integer", "boolean", "null"];
/** Throws INVALID_SCHEMA for text that `define schema` refuses, for whatever reason. */
export declare function assertStructuredSchemaText(text: string): void;
