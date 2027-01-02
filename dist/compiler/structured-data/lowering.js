import { JSON_VALUE_TYPE_V2, STRUCTURED_ATTEMPT_NUMBER_V2 } from '../ir-v2/types.js';
import { IrRuntimeError } from '../runtime/error.js';
import { decodeStructuredJson, parseApplicationJson } from './runtime.js';
import { parseStructuredDataPath } from './path.js';
import { assertStructuredSchemaText, STRUCTURED_SCHEMA_ID_PATTERN, STRUCTURED_SCHEMA_PROPERTY_TYPES, STRUCTURED_SCHEMA_VERSION_PATTERN } from './schema.js';
import { decodeStructuredYaml } from './yaml.js';
export const STRUCTURED_DATA_EXTENSION_ID = 'kubohiroyastructureddata';
export const STRUCTURED_DATA_PACKAGE_NAME = '@kubohiroya/turbowarp-structured-data';
/**
 * Exact package versions whose manifest signatures and block semantics this lowering was checked
 * against. Any other locked version stops at the first Structured Data block; nothing falls back.
 */
export const STRUCTURED_DATA_PACKAGE_VERSIONS = [
    '0.11.0-rc.1', '0.11.0', '0.11.1', '0.12.0', '0.12.1', '0.12.2', '0.13.0', '0.13.1', '0.13.2',
    '0.14.0', '0.14.1', '0.15.0', '0.15.1', '0.16.0', '0.16.1', '0.16.2', '0.17.0', '0.17.1', '0.18.0',
    '0.18.1', '0.18.2', '0.18.3', '0.19.0', '0.19.1', '0.19.2', '0.19.3', '0.19.4', '0.19.5', '0.19.6', '0.19.7', '0.19.8'
];
/** Where a project saves what a failed block does. A block without it continues. */
export const STRUCTURED_DATA_FAILURE_FIELD = 'ON_ERROR';
/** The versions with that setting. In every other one, a failure ends the script. */
const FAILURE_MODE_VERSIONS = new Set([
    '0.17.0', '0.17.1', '0.18.0', '0.18.1', '0.18.2', '0.18.3', '0.19.0', '0.19.1', '0.19.2', '0.19.3', '0.19.4', '0.19.5', '0.19.6', '0.19.7', '0.19.8'
]);
export function isStructuredDataEntry(entry) {
    return entry.extensionId === STRUCTURED_DATA_EXTENSION_ID;
}
/**
 * Lowers Structured Data blocks. Named values become request-local IR state: reads go through
 * `named-value`, writes through `named-value-set`, and every path operation is one of the existing
 * immutable json nodes between them.
 */
export class StructuredDataLoweringContext {
    constructor(diagnostics = [], loopIds = []) {
        this.loopIds = loopIds;
        this.diagnostics = diagnostics;
    }
    lowerReporter(entry, args, sourceRef, failureField) {
        const value = this.reporterValue(entry, args, sourceRef);
        const onFailure = failureMode(entry, failureField);
        // The reporters of the current iteration cannot fail: a loop around them is checked here.
        const canFail = args.NAME !== undefined || args.PATH !== undefined || args.SCHEMA_ID !== undefined;
        if (value === undefined || onFailure === undefined || !canFail)
            return value;
        return { kind: 'structured-attempt', valueType: attemptType(value), value, onFailure, sourceRef };
    }
    reporterValue(entry, args, sourceRef) {
        const operation = this.operation(entry, sourceRef);
        if (operation === undefined)
            return undefined;
        switch (operation) {
            case 'structuredData.currentKey':
                return this.current('key', sourceRef);
            case 'structuredData.currentIndex':
                return this.current('index', sourceRef);
            case 'structuredData.currentValue': {
                const value = this.current('value', sourceRef);
                return value === undefined ? undefined : jsonStringify(value, sourceRef);
            }
            case 'structuredData.currentGet':
            case 'structuredData.currentGetText': {
                // The browser checks for an active loop before it parses the path, so a missing loop is the
                // only diagnostic even when the path is also invalid.
                const value = this.current('value', sourceRef);
                if (value === undefined)
                    return undefined;
                const path = this.literalPath(args.PATH, inputSource(sourceRef, 'PATH'));
                if (path === undefined)
                    return undefined;
                const read = jsonGet(value, path, sourceRef);
                return operation === 'structuredData.currentGet' ? jsonStringify(read, sourceRef) : scalarText(read, sourceRef);
            }
            case 'structuredData.hasData': {
                const name = this.name(args, sourceRef);
                return name === undefined ? undefined : { kind: 'named-value-exists', valueType: 'boolean', name, sourceRef };
            }
            case 'structuredData.toJson': {
                const name = this.name(args, sourceRef);
                return name === undefined ? undefined : jsonStringify(namedValue(name, sourceRef), sourceRef);
            }
            case 'structuredData.toYaml': {
                const name = this.name(args, sourceRef);
                if (name === undefined)
                    return undefined;
                return { kind: 'yaml-stringify', valueType: 'string', value: namedValue(name, sourceRef), sourceRef };
            }
            case 'structuredData.schemaOf': {
                const name = this.name(args, sourceRef);
                if (name === undefined)
                    return undefined;
                return jsonStringify({ kind: 'named-value-schema', valueType: 'json-object', name, sourceRef }, sourceRef);
            }
            case 'structuredData.hasSchema': {
                const reference = this.schemaReference(args, sourceRef);
                return reference === undefined ? undefined : { kind: 'schema-exists', valueType: 'boolean', ...reference, sourceRef };
            }
            case 'structuredData.get':
            case 'structuredData.getText':
            case 'structuredData.has':
            case 'structuredData.keys':
            case 'structuredData.length':
            case 'structuredData.typeAtPath': {
                const name = this.name(args, sourceRef);
                const path = this.literalPath(args.PATH, inputSource(sourceRef, 'PATH'));
                if (name === undefined || path === undefined)
                    return undefined;
                const root = namedValue(name, sourceRef);
                if (operation === 'structuredData.get')
                    return jsonStringify(jsonGet(root, path, sourceRef), sourceRef);
                if (operation === 'structuredData.getText')
                    return scalarText(jsonGet(root, path, sourceRef), sourceRef);
                if (operation === 'structuredData.has')
                    return { kind: 'json-has', valueType: 'boolean', root, path, sourceRef };
                if (operation === 'structuredData.keys') {
                    return jsonStringify({ kind: 'json-keys', valueType: 'json-array', root, path, sourceRef }, sourceRef);
                }
                if (operation === 'structuredData.typeAtPath')
                    return { kind: 'json-type', valueType: 'string', root, path, sourceRef };
                return { kind: 'json-length', valueType: 'number', root, path, sourceRef };
            }
            default:
                return this.unsupported(operation, sourceRef);
        }
    }
    lowerStatement(entry, args, sourceRef, failureField) {
        const statement = this.command(entry, args, sourceRef);
        const onFailure = failureMode(entry, failureField);
        return statement === undefined || onFailure === undefined ? statement : { ...statement, onFailure };
    }
    command(entry, args, sourceRef) {
        const operation = this.operation(entry, sourceRef);
        if (operation === undefined)
            return undefined;
        switch (operation) {
            case 'structuredData.parseJson':
            case 'structuredData.parseYaml': {
                // The browser decodes TEXT before it checks NAME, so the TEXT diagnostic comes first.
                const text = args.TEXT;
                if (text === undefined)
                    return this.missingArgument('TEXT', sourceRef);
                const format = operation === 'structuredData.parseYaml' ? 'yaml' : 'json';
                const value = this.decodeText(text, inputSource(sourceRef, 'TEXT'), format);
                const name = this.name(args, sourceRef);
                if (value === undefined || name === undefined)
                    return undefined;
                return { kind: 'named-value-set', name, value, schema: 'drop', sourceRef };
            }
            case 'structuredData.parseJsonWithSchema':
            case 'structuredData.parseYamlWithSchema': {
                const schema = this.schemaReference(args, sourceRef);
                const name = this.name(args, sourceRef);
                if (args.TEXT === undefined)
                    return this.missingArgument('TEXT', sourceRef);
                const format = operation === 'structuredData.parseYamlWithSchema' ? 'yaml' : 'json';
                const value = this.decodeText(args.TEXT, inputSource(sourceRef, 'TEXT'), format);
                if (schema === undefined || name === undefined || value === undefined)
                    return undefined;
                return { kind: 'named-value-set', name, value, schema, sourceRef };
            }
            case 'structuredData.defineSchema': {
                const reference = this.schemaReference(args, sourceRef);
                const text = this.schemaInput(args, 'TEXT', isSchemaText, 'a JSON Schema document of the supported subset', sourceRef);
                if (reference === undefined || text === undefined)
                    return undefined;
                return { kind: 'schema-define', ...reference, text, sourceRef };
            }
            case 'structuredData.beginSchema': {
                const reference = this.schemaReference(args, sourceRef);
                const extra = this.schemaInput(args, 'EXTRA', oneOf(['allow', 'reject']), 'allow or reject', sourceRef);
                if (reference === undefined || extra === undefined)
                    return undefined;
                return { kind: 'schema-begin', ...reference, extra, sourceRef };
            }
            case 'structuredData.addSchemaProperty': {
                const property = this.schemaInput(args, 'PROPERTY', (text) => text !== '', 'a property name', sourceRef);
                const types = STRUCTURED_SCHEMA_PROPERTY_TYPES;
                const type = this.schemaInput(args, 'TYPE', oneOf(types), `one of ${types.join(', ')}`, sourceRef);
                const required = this.schemaInput(args, 'REQUIRED', oneOf(['required', 'optional']), 'required or optional', sourceRef);
                if (property === undefined || type === undefined || required === undefined)
                    return undefined;
                return { kind: 'schema-property', property, type, required, sourceRef };
            }
            case 'structuredData.commitSchema':
                return { kind: 'schema-commit', sourceRef };
            case 'structuredData.deleteSchema': {
                const reference = this.schemaReference(args, sourceRef);
                return reference === undefined ? undefined : { kind: 'schema-delete', ...reference, sourceRef };
            }
            case 'structuredData.set': {
                const name = this.name(args, sourceRef);
                const path = this.literalPath(args.PATH, inputSource(sourceRef, 'PATH'));
                const valueArgument = args.VALUE;
                if (valueArgument === undefined)
                    return this.missingArgument('VALUE', sourceRef);
                const replacement = this.parseJsonArgument(valueArgument, inputSource(sourceRef, 'VALUE'));
                if (name === undefined || path === undefined || replacement === undefined)
                    return undefined;
                return {
                    kind: 'named-value-set',
                    name,
                    value: {
                        kind: 'json-set',
                        valueType: JSON_VALUE_TYPE_V2,
                        root: namedValue(name, sourceRef),
                        path,
                        value: replacement,
                        sourceRef
                    },
                    schema: 'keep',
                    sourceRef
                };
            }
            case 'structuredData.delete': {
                const name = this.name(args, sourceRef);
                const path = this.literalPath(args.PATH, inputSource(sourceRef, 'PATH'));
                if (path !== undefined && path.length === 0) {
                    this.report('TW2_STRUCTURED_INVALID_PATH', 'Structured Data delete cannot target the root path.', 'The browser extension rejects deleting the root value.', 'Delete a child key/index, or use delete data to remove the whole value.', inputSource(sourceRef, 'PATH'));
                    return undefined;
                }
                if (name === undefined || path === undefined)
                    return undefined;
                return {
                    kind: 'named-value-set',
                    name,
                    value: { kind: 'json-delete', valueType: JSON_VALUE_TYPE_V2, root: namedValue(name, sourceRef), path, sourceRef },
                    schema: 'keep',
                    sourceRef
                };
            }
            case 'structuredData.appendJson':
            case 'structuredData.insertJson': {
                // Like parse JSON, the browser decodes VALUE, with the codec limits, before it checks NAME.
                if (args.VALUE === undefined)
                    return this.missingArgument('VALUE', sourceRef);
                const value = this.decodeText(args.VALUE, inputSource(sourceRef, 'VALUE'));
                const name = this.name(args, sourceRef);
                const path = this.literalPath(args.PATH, inputSource(sourceRef, 'PATH'));
                const inserts = operation === 'structuredData.insertJson';
                const index = inserts ? this.index(args, 'INDEX', sourceRef) : undefined;
                if (value === undefined || name === undefined || path === undefined || (inserts && index === undefined))
                    return undefined;
                return this.update(name, {
                    kind: 'json-insert',
                    valueType: JSON_VALUE_TYPE_V2,
                    value,
                    root: namedValue(name, sourceRef),
                    path,
                    ...(index === undefined ? {} : { index }),
                    sourceRef
                }, sourceRef);
            }
            case 'structuredData.swapItems': {
                const name = this.name(args, sourceRef);
                const path = this.literalPath(args.PATH, inputSource(sourceRef, 'PATH'));
                const a = this.index(args, 'A', sourceRef);
                const b = this.index(args, 'B', sourceRef);
                if (name === undefined || path === undefined || a === undefined || b === undefined)
                    return undefined;
                const root = namedValue(name, sourceRef);
                return this.update(name, { kind: 'json-swap', valueType: JSON_VALUE_TYPE_V2, root, path, a, b, sourceRef }, sourceRef);
            }
            case 'structuredData.copyAtPath': {
                const from = this.name(args, sourceRef, 'FROM');
                const source = this.literalPath(args.SOURCE, inputSource(sourceRef, 'SOURCE'));
                const name = this.name(args, sourceRef);
                const path = this.literalPath(args.PATH, inputSource(sourceRef, 'PATH'));
                if (from === undefined || source === undefined || name === undefined || path === undefined)
                    return undefined;
                return this.update(name, {
                    kind: 'json-copy',
                    valueType: JSON_VALUE_TYPE_V2,
                    value: jsonGet(namedValue(from, sourceRef), source, sourceRef),
                    root: namedValue(name, sourceRef),
                    path,
                    sourceRef
                }, sourceRef);
            }
            case 'structuredData.deleteData': {
                const name = this.name(args, sourceRef);
                return name === undefined ? undefined : { kind: 'named-value-delete', name, sourceRef };
            }
            default:
                return this.unsupported(operation, sourceRef);
        }
    }
    lowerForEach(entry, args, sourceRef, lowerBody, failureField) {
        const operation = this.operation(entry, sourceRef);
        if (operation !== 'structuredData.forEach') {
            if (operation !== undefined)
                this.unsupported(operation, sourceRef);
            return undefined;
        }
        const name = this.name(args, sourceRef);
        const path = this.literalPath(args.PATH, inputSource(sourceRef, 'PATH'));
        const maxIterations = this.literalMaximum(args.MAX, inputSource(sourceRef, 'MAX'));
        if (name === undefined || path === undefined || maxIterations === undefined)
            return undefined;
        const loopId = `structured_${sourceRef.targetIndex}_${sanitizeId(sourceRef.blockId)}`;
        const nested = new StructuredDataLoweringContext(this.diagnostics, [...this.loopIds, loopId]);
        const body = lowerBody(nested);
        // json-for-each evaluates its root once, so the loop walks the value as it was when the loop
        // started, as the browser does by copying the entries out before the first iteration.
        const onFailure = failureMode(entry, failureField);
        return {
            kind: 'json-for-each',
            loopId,
            root: namedValue(name, sourceRef),
            path,
            maxIterations,
            body,
            ...(onFailure === undefined ? {} : { onFailure }),
            sourceRef
        };
    }
    update(name, value, sourceRef) {
        return { kind: 'named-value-set', name, value, schema: 'keep', sourceRef };
    }
    schemaReference(args, sourceRef) {
        const matches = (pattern) => (text) => pattern.test(text);
        const id = this.schemaInput(args, 'SCHEMA_ID', matches(STRUCTURED_SCHEMA_ID_PATTERN), 'a lowercase letter followed by up to 127 lowercase letters, digits, dots, or hyphens', sourceRef);
        const version = this.schemaInput(args, 'VERSION', matches(STRUCTURED_SCHEMA_VERSION_PATTERN), 'a complete Semantic Version such as 1.0.0', sourceRef);
        return id === undefined || version === undefined ? undefined : { id, version };
    }
    /** A schema input may be any expression; a literal that the browser would refuse is known to fail. */
    schemaInput(args, input, accepts, expected, sourceRef) {
        const value = args[input];
        if (value === undefined)
            return this.missingArgument(input, sourceRef);
        if (!isLiteralText(value) || accepts(value.value.trim()))
            return value;
        this.report('TW2_STRUCTURED_INVALID_SCHEMA', `Structured Data ${input} must be ${expected}.`, 'The browser extension rejects any other value with INVALID_SCHEMA.', 'Correct the literal, or read the value from the request.', inputSource(sourceRef, input));
        return undefined;
    }
    /** An index may be any expression; a literal that no array has is known to fail. */
    index(args, input, sourceRef) {
        const index = args[input];
        if (index === undefined)
            return this.missingArgument(input, sourceRef);
        if (index.kind !== 'literal' || (Number.isSafeInteger(index.value) && index.value >= 0))
            return index;
        this.report('TW2_STRUCTURED_INVALID_INDEX', `Structured Data ${input} must be a whole number of 0 or more.`, 'The browser extension rejects any other index with INDEX_OUT_OF_RANGE.', 'Count items from 0.', inputSource(sourceRef, input));
        return undefined;
    }
    operation(entry, sourceRef) {
        if (entry.extensionId !== STRUCTURED_DATA_EXTENSION_ID ||
            entry.packageName !== STRUCTURED_DATA_PACKAGE_NAME ||
            !STRUCTURED_DATA_PACKAGE_VERSIONS.includes(entry.packageVersion) ||
            entry.block.server?.supported !== true ||
            entry.block.server.irOperation === undefined) {
            this.unsupported(entry.projectOpcode, sourceRef);
            return undefined;
        }
        return entry.block.server.irOperation;
    }
    current(field, sourceRef) {
        const loopId = this.loopIds[this.loopIds.length - 1];
        if (loopId === undefined) {
            this.report('TW2_ITERATION_CONTEXT_REQUIRED', `Structured Data current ${field} requires an enclosing for-each.`, 'Iteration reporters bind to the nearest lexical Structured Data loop.', 'Move the reporter into a for-each body.', sourceRef);
            return undefined;
        }
        if (field === 'key')
            return { kind: 'iteration-key', valueType: 'string', loopId, sourceRef };
        if (field === 'index')
            return { kind: 'iteration-index', valueType: 'number', loopId, sourceRef };
        return { kind: 'iteration-value', valueType: JSON_VALUE_TYPE_V2, loopId, sourceRef };
    }
    /** NAME may be any expression; only a literal that is empty after trimming is known to fail. */
    name(args, sourceRef, input = 'NAME') {
        const name = args[input];
        if (name === undefined)
            return this.missingArgument(input, sourceRef);
        if (isLiteralText(name) && name.value.trim().length === 0) {
            this.report('TW2_STRUCTURED_INVALID_NAME', 'Structured Data name literal is empty.', 'The browser extension trims the name and rejects an empty one with INVALID_NAME.', 'Give the value a non-empty name.', inputSource(sourceRef, input));
            return undefined;
        }
        return name;
    }
    /** Text the browser reads with its codec: a literal is decoded now with the codec limits, anything else at runtime. */
    decodeText(expression, sourceRef, format = 'json') {
        if (!isLiteralText(expression)) {
            return { kind: 'structured-decode', valueType: JSON_VALUE_TYPE_V2, format, text: expression, sourceRef };
        }
        try {
            const value = format === 'yaml' ? decodeStructuredYaml(expression.value) : decodeStructuredJson(expression.value);
            return literal(jsonLiteralType(value), value, sourceRef);
        }
        catch (error) {
            if (!(error instanceof IrRuntimeError))
                throw error;
            const overLimit = error.code === 'PARSE_LIMIT_EXCEEDED';
            this.report('TW2_STRUCTURED_INVALID_LITERAL', `Structured Data ${format.toUpperCase()} literal ${overLimit ? 'exceeds the parse limits' : 'is invalid'}.`, overLimit
                ? 'The browser codec rejects text over 256 KiB, deeper than 64 levels, or with more than 50,000 values.'
                : 'Literal text is validated during compilation instead of deferring a known failure to runtime.', overLimit ? 'Shrink the literal or read the text from the request.' : `Provide valid ${format.toUpperCase()} text.`, sourceRef);
            return undefined;
        }
    }
    /** set VALUE: the browser only JSON.parses it, so neither literal nor dynamic VALUE has codec limits. */
    parseJsonArgument(expression, sourceRef) {
        if (isLiteralText(expression)) {
            try {
                const value = parseApplicationJson(expression.value);
                return literal(jsonLiteralType(value), value, sourceRef);
            }
            catch (error) {
                if (!(error instanceof IrRuntimeError))
                    throw error;
                this.report('TW2_STRUCTURED_INVALID_LITERAL', 'Structured Data JSON literal is invalid.', 'Literal JSON is validated during compilation instead of deferring a known failure to runtime.', 'Provide valid JSON text.', sourceRef);
                return undefined;
            }
        }
        const text = this.jsonText(expression, sourceRef);
        return text === undefined ? undefined : { kind: 'json-parse', valueType: JSON_VALUE_TYPE_V2, text, sourceRef };
    }
    jsonText(expression, sourceRef) {
        if (expression.valueType === 'json-text')
            return expression;
        if (expression.valueType === 'string') {
            return { kind: 'json-text-coerce', valueType: 'json-text', input: expression, sourceRef };
        }
        this.report('TW2_STRUCTURED_TYPE_MISMATCH', 'Structured Data JSON input must be string or json-text.', 'Application JSON text is a nominal boundary and is not interchangeable with typed JSON values.', 'Serialize the typed JSON value or pass a string expression.', sourceRef);
        return undefined;
    }
    literalPath(expression, sourceRef) {
        if (!isLiteralText(expression)) {
            this.report('TW2_STRUCTURED_DYNAMIC_PATH', 'Structured Data path must be a compile-time string literal.', 'The compiler accepts only the locked tw-structured-path grammar and does not evaluate dynamic paths.', 'Replace the path input with a literal such as $.items[0].', sourceRef);
            return undefined;
        }
        try {
            return parseStructuredDataPath(expression.value);
        }
        catch {
            this.report('TW2_STRUCTURED_INVALID_PATH', 'Structured Data path literal is invalid.', 'The path does not match $, .identifier, [index], or ["key"].', 'Correct the literal path syntax.', sourceRef);
            return undefined;
        }
    }
    literalMaximum(expression, sourceRef) {
        const value = expression?.kind === 'literal' && expression.valueType === 'number' ? expression.value : undefined;
        if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 1)
            return value;
        this.report('TW2_STRUCTURED_INVALID_MAX', 'Structured Data for-each maximum must be an integer literal of 1 or more.', 'A static maximum is required to prove the route work bound.', 'Use a whole number of 1 or more.', sourceRef);
        return undefined;
    }
    missingArgument(name, sourceRef) {
        this.report('TW2_STRUCTURED_TYPE_MISMATCH', `Structured Data argument ${name} is missing.`, 'The project block does not match its locked manifest signature.', 'Recreate the block with the locked extension version.', inputSource(sourceRef, name));
    }
    unsupported(operation, sourceRef) {
        this.report('TW2_UNSUPPORTED_OPERATION', `Structured Data operation is not supported here: ${operation}`, 'Only compiler-allowlisted operations from a verified locked manifest version may be lowered.', 'Lock a verified Structured Data version and use its blocks.', sourceRef);
    }
    report(code, message, reason, suggestion, sourceRef) {
        this.diagnostics.push({ severity: 'error', code, message, reason, suggestion, sourceRef });
    }
}
function oneOf(values) {
    return (text) => values.includes(text);
}
function isSchemaText(text) {
    try {
        assertStructuredSchemaText(text);
        return true;
    }
    catch {
        return false;
    }
}
function failureMode(entry, field) {
    if (!FAILURE_MODE_VERSIONS.has(entry.packageVersion))
        return undefined;
    return field === 'stop' ? 'stop' : 'continue';
}
function attemptType({ valueType }) {
    if (valueType === 'number')
        return structuredClone(STRUCTURED_ATTEMPT_NUMBER_V2);
    return valueType;
}
function isLiteralText(expression) {
    return (expression?.kind === 'literal' &&
        (expression.valueType === 'string' || expression.valueType === 'json-text') &&
        typeof expression.value === 'string');
}
function jsonLiteralType(value) {
    if (value === null)
        return 'null';
    if (Array.isArray(value))
        return 'json-array';
    if (typeof value === 'object')
        return 'json-object';
    if (typeof value === 'boolean')
        return 'boolean';
    if (typeof value === 'number')
        return 'number';
    return 'string';
}
function literal(valueType, value, sourceRef) {
    return { kind: 'literal', valueType, value, sourceRef };
}
/** Each read gets its own copy of the name, so no IR node is shared between two parents. */
function namedValue(name, sourceRef) {
    return { kind: 'named-value', valueType: JSON_VALUE_TYPE_V2, name: structuredClone(name), sourceRef };
}
function jsonGet(root, path, sourceRef) {
    return { kind: 'json-get', valueType: JSON_VALUE_TYPE_V2, root, path, sourceRef };
}
function jsonStringify(value, sourceRef) {
    return { kind: 'json-stringify', valueType: 'json-text', value, sourceRef };
}
function scalarText(value, sourceRef) {
    return { kind: 'json-scalar-text', valueType: 'string', value, sourceRef };
}
function inputSource(sourceRef, input) {
    return { ...sourceRef, input };
}
function sanitizeId(value) {
    const sanitized = value.replace(/[^A-Za-z0-9_]/g, '_');
    return /^[A-Za-z_]/.test(sanitized) ? sanitized : `_${sanitized}`;
}
//# sourceMappingURL=lowering.js.map