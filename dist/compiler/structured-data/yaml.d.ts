import type { JsonValue } from '../ir-v2/types.js';
/** Decodes YAML text with the codec that Structured Data's `parse YAML` block uses. */
export declare function decodeStructuredYaml(text: string): JsonValue;
