import { extensionConfig } from '../config.js';
import { DEPLOY_IR_V2_VERSION } from './ir-v2/types.js';
import { compareHttpRoutes, httpRouteKey, parseHttpRoute } from '../http-routes.js';
import { comparesRoute, readRouteGuard } from './route-guard.js';
import { HTML_BLOCKS, readScratchOperator } from './scratch-blocks.js';
import { SCRATCH_OPERATORS_V2 } from './ir-v2/operators.js';
import { isKvsEntry, KvsLoweringContext } from './kvs/lowering.js';
import { lowerNamedBodyResponse } from './named-body/lowering.js';
import { isStructuredDataEntry, STRUCTURED_DATA_FAILURE_FIELD, StructuredDataLoweringContext } from './structured-data/lowering.js';
import { validateTurboWarpServerSubset } from './validator/turbowarp-subset.js';
/** A project.json has no title, so every project gets this name unless the caller gives one. */
export const DEFAULT_APPLICATION_NAME = 'turbowarp-worker';
const PREFIX = `${extensionConfig.id}_`;
const HAT_OPCODE = `${PREFIX}whenHttpRequestReceived`;
const ROUTE_HAT_OPCODE = `${PREFIX}whenHttpRouteRequested`;
const NAMED_RESPONSE_OPCODE = `${PREFIX}respondWithNamedBody`;
/** Compiles the locked server-executable TurboWarp subset directly into typed IR v2. */
export function compileTurboWarpProjectV2(value, registry) {
    const subsetDiagnostics = validateTurboWarpServerSubset(value, registry).map(toCompilerDiagnostic);
    if (subsetDiagnostics.length > 0)
        return { ir: emptyIr(), diagnostics: subsetDiagnostics, warnings: [] };
    const project = object(value);
    if (!Array.isArray(project.targets))
        throw new Error('TurboWarp project.targets must be an array.');
    const diagnostics = [];
    const warnings = [];
    const capabilities = [];
    const routes = [];
    const explicitRoutes = [];
    const structured = new StructuredDataLoweringContext();
    let discoveredHandlers = 0;
    project.targets.forEach((rawTarget, targetIndex) => {
        const target = object(rawTarget);
        const targetName = typeof target.name === 'string' ? target.name : `target-${targetIndex}`;
        const blocks = blockMap(target.blocks);
        const path = target.isStage === true ? '/' : `/${routeSegment(targetName)}`;
        const context = {
            blocks,
            targetIndex,
            targetName,
            ...(registry === undefined ? {} : { registry }),
            diagnostics,
            capabilities,
            warnings
        };
        for (const [hatId, hat] of Object.entries(blocks)) {
            if ((hat.opcode !== HAT_OPCODE && hat.opcode !== ROUTE_HAT_OPCODE) || hat.topLevel !== true)
                continue;
            discoveredHandlers += 1;
            const firstId = blockId(hat.next);
            const hatSource = sourceRef(context, hatId, hat.opcode);
            if (firstId === null) {
                report(context, 'TW2_EMPTY_HANDLER', 'HTTP request hat has no handler body.', hatSource);
                continue;
            }
            const routeIndex = routes.length + explicitRoutes.length;
            if (hat.opcode === ROUTE_HAT_OPCODE) {
                const route = readRoute(context, hat, hatSource);
                const ir = route && compileRouteBody(context, firstId, route.method, route.path, hatSource, routeIndex, structured);
                if (route && ir)
                    explicitRoutes.push({ route, ir });
                continue;
            }
            const first = blocks[firstId];
            const conditionId = first?.opcode === 'control_if' ? inputBlockId(inputMap(first.inputs).CONDITION) : null;
            if (conditionId === null || readRouteGuard(blocks, conditionId)?.path === undefined) {
                warnings.push({
                    severity: 'warning',
                    code: 'TW2_ROUTE_FROM_NAME',
                    message: `After conversion this hat only answers ${path}, although in TurboWarp it receives every request. ` +
                        'Use "when HTTP [METHOD] [PATH] is requested" to choose the path.',
                    sourceRef: hatSource
                });
            }
            const route = first?.opcode === 'control_if' && comparesRoute(blocks, conditionId)
                ? compileRouteGuard(context, firstId, path, hatSource, routeIndex, structured)
                : compileRouteBody(context, firstId, 'ALL', path, hatSource, routeIndex, structured);
            if (route !== null)
                routes.push(route);
        }
    });
    diagnostics.push(...structured.diagnostics);
    if (discoveredHandlers === 0) {
        diagnostics.push({
            severity: 'error',
            code: 'TW2_NO_ROUTES',
            message: 'No compilable HTTP request handlers were found.'
        });
    }
    rejectDuplicateRoutes([
        ...explicitRoutes.map(({ route, ir }) => ({ key: httpRouteKey(route), route: ir })),
        ...routes.map((route) => ({ key: `${route.method} ${route.path}`, route }))
    ], diagnostics);
    // The router takes the first match. As in TurboWarp, that is the most specific path, and then the other hats.
    explicitRoutes.sort((left, right) => compareHttpRoutes(left.route, right.route));
    return {
        ir: {
            version: DEPLOY_IR_V2_VERSION,
            name: DEFAULT_APPLICATION_NAME,
            auth: { kind: 'none' },
            capabilities: deduplicateCapabilities(capabilities),
            routes: [...explicitRoutes.map(({ ir }) => ir), ...routes]
        },
        diagnostics,
        warnings
    };
}
function readRoute(context, hat, hatSource) {
    const methodField = inputMap(hat.fields).METHOD;
    const path = inputMap(hat.inputs).PATH;
    if (inputBlockId(path) !== null) {
        report(context, 'TW2_ROUTE_INVALID', 'Type the path into the hat; it cannot come from another block.', hatSource);
        return null;
    }
    const method = Array.isArray(methodField) ? String(methodField[0]) : '';
    const route = parseHttpRoute(method, literalValue(path));
    if (route === null) {
        report(context, 'TW2_ROUTE_INVALID', `${JSON.stringify(`${method} ${literalValue(path)}`)} is not a method and a path such as "GET /posts/:id". ` +
            'A path cannot contain : (except before a parameter name) * ? # % { } or a backslash.', hatSource);
    }
    return route;
}
function compileRouteGuard(context, guardId, path, hatSource, routeIndex, structured) {
    const guard = context.blocks[guardId];
    if (guard === undefined)
        return null;
    const inputs = inputMap(guard.inputs);
    const conditionId = inputBlockId(inputs.CONDITION);
    const bodyId = inputBlockId(inputs.SUBSTACK);
    const route = conditionId === null ? null : readRouteGuard(context.blocks, conditionId);
    if (route === null || bodyId === null) {
        report(context, 'TW2_UNSUPPORTED_GUARD', 'Top-level control_if must compare current HTTP method with GET, POST, PUT, PATCH, DELETE, or OPTIONS, optionally joined by "and" with current request path = a lower-case literal path.', sourceRef(context, guardId, 'control_if'));
        return null;
    }
    if (blockId(guard.next) !== null) {
        report(context, 'TW2_UNSUPPORTED_CONTROL_FLOW', 'A route guard must be the only command after the HTTP request hat.', sourceRef(context, guardId, 'control_if'));
        return null;
    }
    return compileRouteBody(context, bodyId, route.method, route.path ?? path, hatSource, routeIndex, structured);
}
function compileRouteBody(context, firstId, method, path, hatSource, routeIndex, structured) {
    const compiled = compileStack(context, firstId, structured);
    if (compiled === null)
        return null;
    const body = compiled.statements;
    if (compiled.flow.running) {
        report(context, 'TW2_MISSING_RESPONSE', 'Every handler must end with a response block, whichever branch it takes.', blockSource(context, firstId));
        return null;
    }
    return {
        id: routeId(context.targetName, method.toLowerCase(), routeIndex),
        method,
        path,
        auth: 'public',
        body,
        sourceRef: hatSource
    };
}
function compileStack(context, firstId, structured) {
    const statements = [];
    let flow = { running: true, answered: false };
    const visited = new Set();
    let id = firstId;
    while (id !== null) {
        if (visited.has(id)) {
            report(context, 'TW2_BLOCK_CYCLE', 'Handler block chain contains a cycle.', blockSource(context, id));
            return null;
        }
        visited.add(id);
        const block = context.blocks[id];
        if (block === undefined || typeof block.opcode !== 'string') {
            report(context, 'TW2_MISSING_BLOCK', `Handler references missing block ${id}.`, sourceRef(context, id, '<missing>'));
            return null;
        }
        if (block.opcode === 'control_stop') {
            if (!compileStop(context, id, block, flow))
                return null;
            return { statements, flow: { running: false, answered: false } };
        }
        if (flow.answered) {
            report(context, 'TW2_RESPONSE_NOT_LAST', 'A block runs after a response. Move it before the response, put it into "else", or end the branch with "stop this script".', blockSource(context, id));
            return null;
        }
        if (block.opcode === 'control_if' || block.opcode === 'control_if_else') {
            const branch = compileBranch(context, id, block, structured);
            if (branch === null)
                return null;
            statements.push(...branch.statements);
            flow = branch.flow;
        }
        else {
            const statement = compileStatement(context, id, block, structured);
            if (statement === null)
                return null;
            statements.push(statement);
            if (isTerminalResponse(statement))
                flow = { running: false, answered: true };
        }
        id = blockId(block.next);
    }
    return { statements, flow };
}
/** "stop this script" ends a branch that has answered. Without an answer the request would get none. */
function compileStop(context, id, block, flow) {
    const option = inputMap(block.fields).STOP_OPTION;
    if (!Array.isArray(option) || option[0] !== 'this script') {
        report(context, 'TW2_UNSUPPORTED_COMMAND', 'Only "stop this script" can be used in a handler.', blockSource(context, id));
        return false;
    }
    if (flow.running) {
        report(context, 'TW2_MISSING_RESPONSE', '"stop this script" ends the handler before it has answered.', blockSource(context, id));
        return false;
    }
    return true;
}
function compileBranch(context, id, block, structured) {
    const inputs = inputMap(block.inputs);
    const nothing = { statements: [], flow: { running: true, answered: false } };
    const branch = (input) => {
        const firstId = inputBlockId(input);
        return firstId === null ? nothing : compileStack(context, firstId, structured);
    };
    const condition = compileCondition(context, inputs.CONDITION, id, structured);
    const then = branch(inputs.SUBSTACK);
    const otherwise = block.opcode === 'control_if_else' ? branch(inputs.SUBSTACK2) : nothing;
    if (condition === null || then === null || otherwise === null)
        return null;
    return {
        statements: [
            {
                kind: 'if',
                condition,
                then: then.statements,
                ...(otherwise.statements.length === 0 ? {} : { else: otherwise.statements }),
                sourceRef: blockSource(context, id)
            }
        ],
        flow: {
            running: then.flow.running || otherwise.flow.running,
            answered: then.flow.answered || otherwise.flow.answered
        }
    };
}
/** A boolean slot. Scratch takes an empty one as false. */
function compileCondition(context, input, ownerId, structured) {
    const sourceRef = blockSource(context, ownerId);
    if (inputBlockId(input) === null)
        return { kind: 'literal', valueType: 'boolean', value: false, sourceRef };
    const value = compileExpression(context, input, ownerId, structured);
    if (value === null || value.valueType === 'boolean')
        return value;
    return { kind: 'scratch-operator', valueType: 'boolean', operator: 'to-boolean', inputs: [value], sourceRef };
}
function compileStatement(context, id, block, structured) {
    const opcode = block.opcode;
    const inputs = inputMap(block.inputs);
    const source = sourceRef(context, id, opcode);
    if (opcode === 'control_repeat') {
        const count = integerLiteral(inputs.TIMES);
        const bodyId = inputBlockId(inputs.SUBSTACK);
        if (count === null || count < 0 || count > 1000) {
            report(context, 'TW2_LOOP_BOUND_INVALID', 'repeat requires an integer literal from 0 to 1000.', source);
            return null;
        }
        const body = bodyId === null ? [] : compileStack(context, bodyId, structured)?.statements;
        return body === undefined ? null : { kind: 'bounded-loop', maxIterations: count, body, sourceRef: source };
    }
    const manifestEntry = context.registry?.byProjectOpcode.get(opcode);
    if (manifestEntry?.block.blockType === 'LOOP') {
        const bodyId = inputBlockId(inputs.SUBSTACK);
        const args = compileManifestArguments(context, manifestEntry, inputs, id, structured);
        if (args === null)
            return null;
        let bodyFailed = false;
        const statement = structured.lowerForEach(manifestEntry, args, source, (nested) => {
            const body = bodyId === null ? [] : compileStack(context, bodyId, nested)?.statements;
            if (body === undefined) {
                bodyFailed = true;
                return [];
            }
            return body;
        }, failureField(block));
        return bodyFailed || statement === undefined ? null : statement;
    }
    if (opcode === `${PREFIX}setHttpStatus`) {
        const status = Number(literalValue(inputs.STATUS));
        if (!Number.isInteger(status) || status < 100 || status > 599) {
            report(context, 'TW2_DYNAMIC_STATUS', 'HTTP status must be a literal integer from 100 to 599.', source);
            return null;
        }
        return { kind: 'set-status', status, sourceRef: source };
    }
    if (opcode === `${PREFIX}setResponseHeader`) {
        const name = literalValue(inputs.NAME).trim().toLowerCase();
        if (!safeHeader(name)) {
            report(context, 'TW2_UNSAFE_HEADER', `Unsafe or runtime-owned response header: ${name}`, source);
            return null;
        }
        const value = compileExpression(context, inputs.VALUE, id, structured);
        return value === null ? null : { kind: 'set-header', name, value, sourceRef: source };
    }
    if (opcode === `${PREFIX}removeResponseHeader`) {
        const name = literalValue(inputs.NAME).trim().toLowerCase();
        if (!safeHeader(name)) {
            report(context, 'TW2_UNSAFE_HEADER', `Unsafe or runtime-owned response header: ${name}`, source);
            return null;
        }
        return { kind: 'remove-header', name, sourceRef: source };
    }
    if (opcode === `${PREFIX}setHandlerVariable` || opcode === `${PREFIX}changeHandlerVariable`) {
        const name = compileExpression(context, inputs.NAME, id, structured);
        const value = compileExpression(context, opcode === `${PREFIX}setHandlerVariable` ? inputs.VALUE : inputs.AMOUNT, id, structured);
        if (name === null || value === null)
            return null;
        return {
            kind: opcode === `${PREFIX}setHandlerVariable` ? 'set-handler-variable' : 'change-handler-variable',
            name,
            value,
            sourceRef: source
        };
    }
    if (opcode === `${PREFIX}deleteHandlerVariable`) {
        const name = compileExpression(context, inputs.NAME, id, structured);
        return name === null ? null : { kind: 'delete-handler-variable', name, sourceRef: source };
    }
    if (opcode === `${PREFIX}clearHandlerVariables`)
        return { kind: 'clear-handler-variables', sourceRef: source };
    if (opcode === NAMED_RESPONSE_OPCODE) {
        const lowered = lowerNamedBodyResponse(namedArguments(inputs, source), source);
        context.diagnostics.push(...lowered.diagnostics);
        if (lowered.statement !== undefined)
            addCapability(context, { kind: 'named-body-provider' });
        return lowered.statement ?? null;
    }
    const responseFormats = {
        [`${PREFIX}respondWithText`]: 'text',
        [`${PREFIX}respondWithHtml`]: 'html',
        [`${PREFIX}respondWithJson`]: 'json',
        [`${PREFIX}sendResponse`]: 'text'
    };
    const format = responseFormats[opcode];
    if (format !== undefined) {
        const body = compileExpression(context, inputs.BODY, id, structured);
        return body === null ? null : { kind: 'respond', format, body, sourceRef: source };
    }
    if (manifestEntry !== undefined && isKvsEntry(manifestEntry)) {
        const args = compileManifestArguments(context, manifestEntry, inputs, id, structured);
        if (args === null)
            return null;
        const statement = new KvsLoweringContext(context.diagnostics).lowerStatement(manifestEntry, args, source);
        if (statement !== undefined)
            addCapability(context, { kind: 'key-value-store' });
        return statement ?? null;
    }
    if (manifestEntry !== undefined && isStructuredDataEntry(manifestEntry)) {
        const args = compileManifestArguments(context, manifestEntry, inputs, id, structured);
        if (args === null)
            return null;
        return structured.lowerStatement(manifestEntry, args, source, failureField(block)) ?? null;
    }
    report(context, 'TW2_UNSUPPORTED_COMMAND', `Unsupported command block: ${opcode}`, source);
    return null;
}
function compileExpression(context, input, ownerId, structured) {
    const reporterId = inputBlockId(input);
    if (reporterId === null)
        return literal('string', literalValue(input), blockSource(context, ownerId));
    const reporter = context.blocks[reporterId];
    if (reporter === undefined || typeof reporter.opcode !== 'string') {
        report(context, 'TW2_MISSING_REPORTER', `Expression references missing block ${reporterId}.`, blockSource(context, ownerId));
        return null;
    }
    const source = sourceRef(context, reporterId, reporter.opcode);
    const inputs = inputMap(reporter.inputs);
    const simpleSources = {
        [`${PREFIX}currentHttpMethod`]: 'method',
        [`${PREFIX}currentRequestPath`]: 'path',
        [`${PREFIX}currentRequestUrl`]: 'url',
        [`${PREFIX}currentRequestBody`]: 'body-text',
        [`${PREFIX}currentRequestContentType`]: 'content-type',
        [`${PREFIX}currentRequestClientAddress`]: 'client-address',
        [`${PREFIX}currentRequestId`]: 'request-id'
    };
    const requestSource = simpleSources[reporter.opcode];
    if (requestSource !== undefined) {
        if (requestSource === 'client-address')
            addCapability(context, { kind: 'request-metadata', field: 'client-address' });
        return { kind: 'request', valueType: 'string', source: requestSource, sourceRef: source };
    }
    const namedSources = {
        [`${PREFIX}queryParameter`]: 'query',
        [`${PREFIX}pathParameter`]: 'path-param',
        [`${PREFIX}requestHeader`]: 'header'
    };
    const namedSource = namedSources[reporter.opcode];
    if (namedSource !== undefined) {
        if (inputBlockId(inputs.NAME) !== null) {
            report(context, 'TW2_DYNAMIC_LOOKUP_NAME', 'Request lookup names must be non-empty literals.', source);
            return null;
        }
        const name = literalValue(inputs.NAME);
        if (name.length === 0) {
            report(context, 'TW2_DYNAMIC_LOOKUP_NAME', 'Request lookup names must be non-empty literals.', source);
            return null;
        }
        return { kind: 'request-value', valueType: 'string', source: namedSource, name, sourceRef: source };
    }
    if (reporter.opcode === 'operator_join') {
        const left = compileExpression(context, inputs.STRING1, reporterId, structured);
        const right = compileExpression(context, inputs.STRING2, reporterId, structured);
        return left === null || right === null
            ? null
            : { kind: 'concat', valueType: 'string', left, right, sourceRef: source };
    }
    const html = reporter.opcode.startsWith(PREFIX) ? HTML_BLOCKS[reporter.opcode.slice(PREFIX.length)] : undefined;
    if (html !== undefined) {
        const operands = [];
        for (const name of html.inputs) {
            const operand = compileExpression(context, inputs[name], reporterId, structured);
            if (operand === null)
                return null;
            operands.push(operand);
        }
        return { kind: 'html-build', valueType: 'string', operation: html.operation, inputs: operands, sourceRef: source };
    }
    const operator = readScratchOperator(reporter.opcode, inputMap(reporter.fields));
    if (operator !== undefined) {
        const operands = [];
        for (const name of operator.inputs) {
            const operand = (operator.booleanInputs ? compileCondition : compileExpression)(context, inputs[name], reporterId, structured);
            if (operand === null)
                return null;
            operands.push(operand);
        }
        if (operator.operator.startsWith('current-')) {
            context.warnings.push({
                severity: 'warning',
                code: 'TW2_SERVER_TIME_ZONE',
                message: 'After conversion "current" reports the time of the server, which is UTC on Cloudflare Workers.',
                sourceRef: source
            });
        }
        const { valueType } = SCRATCH_OPERATORS_V2[operator.operator];
        return { kind: 'scratch-operator', valueType, operator: operator.operator, inputs: operands, sourceRef: source };
    }
    if (reporter.opcode === `${PREFIX}handlerVariable` || reporter.opcode === `${PREFIX}handlerVariableExists`) {
        const name = compileExpression(context, inputs.NAME, reporterId, structured);
        if (name === null)
            return null;
        return reporter.opcode === `${PREFIX}handlerVariable`
            ? { kind: 'handler-variable', valueType: { kind: 'union', members: ['number', 'string'] }, name, sourceRef: source }
            : { kind: 'handler-variable-exists', valueType: 'boolean', name, sourceRef: source };
    }
    if (reporter.opcode === `${PREFIX}listHandlerVariables`) {
        return { kind: 'handler-variable-names', valueType: 'string', sourceRef: source };
    }
    const manifestEntry = context.registry?.byProjectOpcode.get(reporter.opcode);
    if (manifestEntry !== undefined) {
        const args = compileManifestArguments(context, manifestEntry, inputs, reporterId, structured);
        if (args === null)
            return null;
        if (isKvsEntry(manifestEntry)) {
            const expression = new KvsLoweringContext(context.diagnostics).lowerReporter(manifestEntry, args, source);
            if (expression !== undefined)
                addCapability(context, { kind: 'key-value-store' });
            return expression ?? null;
        }
        return structured.lowerReporter(manifestEntry, args, source, failureField(reporter)) ?? null;
    }
    report(context, 'TW2_UNSUPPORTED_REPORTER', `Unsupported reporter block: ${reporter.opcode}`, source);
    return null;
}
function compileManifestArguments(context, entry, inputs, ownerId, structured) {
    const args = {};
    for (const argument of entry.block.arguments) {
        const input = inputs[argument.id];
        if (argument.type === 'NUMBER' && inputBlockId(input) === null) {
            args[argument.id] = literal('number', numberLiteral(literalValue(input)), undefined);
            continue;
        }
        const expression = compileExpression(context, input, ownerId, structured);
        if (expression === null)
            return null;
        args[argument.id] = expression;
    }
    return args;
}
function namedArguments(inputs, source) {
    return {
        NAMESPACE: scratchLiteral(inputs.NAMESPACE, 'string', source),
        NAME: scratchLiteral(inputs.NAME, 'string', source),
        KIND: scratchLiteral(inputs.KIND, 'string', source),
        SCOPE: scratchLiteral(inputs.SCOPE, 'string', source),
        TARGET_ID: scratchLiteral(inputs.TARGET_ID, 'string', source),
        REPRESENTATION: scratchLiteral(inputs.REPRESENTATION, 'string', source),
        MAX_BYTES: scratchLiteral(inputs.MAX_BYTES, 'number', source)
    };
}
function scratchLiteral(input, expected, source) {
    if (inputBlockId(input) !== null)
        return { kind: 'request', valueType: 'string', source: 'path', sourceRef: source };
    const raw = literalValue(input);
    return expected === 'number' ? literal('number', Number(raw), source) : literal('string', raw, source);
}
function literal(valueType, value, source) {
    return { kind: 'literal', valueType, value, ...(source === undefined ? {} : { sourceRef: source }) };
}
/** An empty input is no number: the browser reads it as neither an index nor a maximum of 0. */
function numberLiteral(text) {
    return text.trim() === '' ? Number.NaN : Number(text);
}
/** What the project saved for "if it fails", which the manifest does not list. */
function failureField(block) {
    const field = inputMap(block.fields)[STRUCTURED_DATA_FAILURE_FIELD];
    return Array.isArray(field) ? field[0] : undefined;
}
function integerLiteral(input) {
    if (inputBlockId(input) !== null)
        return null;
    const raw = literalValue(input);
    if (!/^-?\d+$/u.test(raw))
        return null;
    const value = Number(raw);
    return Number.isSafeInteger(value) ? value : null;
}
function isTerminalResponse(statement) {
    return statement.kind === 'respond' || statement.kind === 'respond-binary' || statement.kind === 'respond-named-body';
}
function rejectDuplicateRoutes(routes, diagnostics) {
    const seen = new Set();
    for (const { key, route } of routes) {
        if (seen.has(key)) {
            diagnostics.push({
                severity: 'error',
                code: 'TW2_DUPLICATE_ROUTE',
                message: `Duplicate route: ${key}`,
                ...(route.sourceRef === undefined ? {} : { sourceRef: route.sourceRef })
            });
        }
        seen.add(key);
    }
}
function deduplicateCapabilities(capabilities) {
    const entries = new Map();
    for (const capability of capabilities)
        entries.set(capabilityKey(capability), capability);
    return [...entries.entries()]
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([, capability]) => capability);
}
function addCapability(context, capability) {
    context.capabilities.push(capability);
}
function report(context, code, message, source) {
    context.diagnostics.push({ severity: 'error', code, message, ...(source === undefined ? {} : { sourceRef: source }) });
}
function sourceRef(context, blockIdValue, opcode) {
    return { targetIndex: context.targetIndex, targetName: context.targetName, blockId: blockIdValue, opcode };
}
function blockSource(context, id) {
    const opcode = context.blocks[id]?.opcode;
    return sourceRef(context, id, typeof opcode === 'string' ? opcode : '<missing>');
}
function emptyIr() {
    return { version: DEPLOY_IR_V2_VERSION, name: DEFAULT_APPLICATION_NAME, auth: { kind: 'none' }, capabilities: [], routes: [] };
}
function capabilityKey(value) {
    return JSON.stringify(value);
}
function safeHeader(name) {
    return (/^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/u.test(name) &&
        !['connection', 'content-length', 'transfer-encoding', 'upgrade'].includes(name));
}
function routeSegment(name) {
    const normalized = name.normalize('NFKC').trim().toLowerCase().replace(/[^a-z0-9_-]+/gu, '-');
    return normalized.replace(/^-+|-+$/gu, '') || 'sprite';
}
function routeId(target, method, index) {
    return `${routeSegment(target)}-${method}-${index + 1}`;
}
function inputBlockId(value) {
    if (!Array.isArray(value))
        return null;
    return typeof value[1] === 'string' ? value[1] : null;
}
function literalValue(value) {
    if (!Array.isArray(value))
        return '';
    const primary = value[1];
    if (Array.isArray(primary))
        return String(primary[1] ?? '');
    const shadow = value[2];
    if (Array.isArray(shadow))
        return String(shadow[1] ?? '');
    return typeof primary === 'number' || typeof primary === 'boolean' ? String(primary) : '';
}
function inputMap(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value)
        ? value
        : {};
}
function blockMap(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? value : {};
}
function blockId(value) {
    return typeof value === 'string' ? value : null;
}
function object(value) {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
        throw new Error('TurboWarp project value must be an object.');
    }
    return value;
}
function toCompilerDiagnostic(diagnostic) {
    return {
        severity: diagnostic.severity,
        code: diagnostic.code,
        message: diagnostic.message,
        ...(diagnostic.sourceRef === undefined ? {} : { sourceRef: diagnostic.sourceRef })
    };
}
//# sourceMappingURL=turbowarp-v2.js.map