import { parseValue } from '@kubohiroya/turbowarp-yaml-json/codec';
import { IrRuntimeError } from '../runtime/error.js';
import { STRUCTURED_DATA_HTTP_STATUS } from './runtime.js';
const LIMIT_CODES = new Set(['MAX_INPUT_BYTES_EXCEEDED', 'MAX_DEPTH_EXCEEDED', 'MAX_NODES_EXCEEDED']);
/** Decodes YAML text with the codec that Structured Data's `parse YAML` block uses. */
export function decodeStructuredYaml(text) {
    const parsed = parseValue(text, 'yaml');
    if (parsed.success)
        return parsed.value;
    if (LIMIT_CODES.has(parsed.diagnostic.code)) {
        throw new IrRuntimeError('PARSE_LIMIT_EXCEEDED', 'Input exceeds a Structured Data limit.', STRUCTURED_DATA_HTTP_STATUS);
    }
    throw new IrRuntimeError('INVALID_YAML', 'Input must be valid YAML.', STRUCTURED_DATA_HTTP_STATUS);
}
//# sourceMappingURL=yaml.js.map