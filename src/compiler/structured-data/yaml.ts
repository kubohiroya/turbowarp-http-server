import {parseValue} from '@kubohiroya/turbowarp-yaml-json/codec';
import type {JsonValue} from '../ir-v2/types.js';
import {IrRuntimeError} from '../runtime/error.js';
import {STRUCTURED_DATA_HTTP_STATUS} from './runtime.js';

const LIMIT_CODES: ReadonlySet<string> = new Set(['MAX_INPUT_BYTES_EXCEEDED', 'MAX_DEPTH_EXCEEDED', 'MAX_NODES_EXCEEDED']);

/** Decodes YAML text with the codec that Structured Data's `parse YAML` block uses. */
export function decodeStructuredYaml(text: string): JsonValue {
  const parsed = parseValue(text, 'yaml');
  if (parsed.success) return parsed.value as JsonValue;
  if (LIMIT_CODES.has(parsed.diagnostic.code)) {
    throw new IrRuntimeError('PARSE_LIMIT_EXCEEDED', 'Input exceeds a Structured Data limit.', STRUCTURED_DATA_HTTP_STATUS);
  }
  throw new IrRuntimeError('INVALID_YAML', 'Input must be valid YAML.', STRUCTURED_DATA_HTTP_STATUS);
}
