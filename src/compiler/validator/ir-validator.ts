import {
  STRUCTURED_ATTEMPT_NUMBER_V2,
  type BindingDeclarationV2,
  type BindingTypeV2,
  type CapabilityRequirementV2,
  type DeployIrV2,
  type ExpressionIrV2,
  type RouteIrV2,
  type SourceRefV2,
  type StatementIrV2,
  type ValueTypeV2
} from '../ir-v2/types.js';
import {
  DEFAULT_COMPILER_FEATURE_FLAGS,
  type CompilerFeatureFlags
} from '../feature-flags.js';
import {
  DEFAULT_SERVER_SUBSET_POLICY,
  type ServerSubsetDiagnosticCode,
  type ServerSubsetPolicy,
  type TargetCapabilityDiagnostic,
  type TargetNeutralDiagnostic
} from './types.js';
import {BinaryBodyLifetimeTracker} from './resource-lifetime.js';

type BindingEnvironment = Map<string, BindingTypeV2>;

interface ValidationContext {
  route: RouteIrV2;
  diagnostics: TargetNeutralDiagnostic[];
  capabilities: ReadonlySet<string>;
  policy: Readonly<ServerSubsetPolicy>;
  loopDepth: number;
  iterationLoopIds: ReadonlySet<string>;
  binaryBodies: BinaryBodyLifetimeTracker;
  featureFlags: Readonly<CompilerFeatureFlags>;
}

interface FlowResult {
  mayContinue: boolean;
  mayTerminate: boolean;
  bindings: BindingEnvironment;
}

export function validateDeployIrV2Subset(
  ir: DeployIrV2,
  policy: Readonly<ServerSubsetPolicy> = DEFAULT_SERVER_SUBSET_POLICY,
  featureFlags: Readonly<CompilerFeatureFlags> = DEFAULT_COMPILER_FEATURE_FLAGS
): TargetNeutralDiagnostic[] {
  const diagnostics: TargetNeutralDiagnostic[] = [];
  const capabilities = new Set(ir.capabilities.map(capabilityKey));
  if (ir.auth.kind === 'jwt' && ir.routes[0] !== undefined) {
    const context: ValidationContext = {
      route: ir.routes[0],
      diagnostics,
      capabilities,
      policy,
      loopDepth: 0,
      iterationLoopIds: new Set(),
      binaryBodies: new BinaryBodyLifetimeTracker(ir.routes[0].id, diagnostics),
      featureFlags
    };
    requireCapability({kind: 'auth', scheme: ir.auth.scheme}, context, ir.routes[0].sourceRef);
  }
  for (const route of ir.routes) {
    const context: ValidationContext = {
      route,
      diagnostics,
      capabilities,
      policy,
      loopDepth: 0,
      iterationLoopIds: new Set(),
      binaryBodies: new BinaryBodyLifetimeTracker(route.id, diagnostics),
      featureFlags
    };
    const flow = analyzeSequence(route.body, new Map(), context);
    if (flow.mayContinue || !flow.mayTerminate) {
      report(
        context,
        'TW2_MISSING_RESPONSE',
        'Every normal control-flow path must end in one terminal response.',
        'At least one route path reaches the end of the handler without responding.',
        'Add a terminal response to every branch at the top level.',
        route.sourceRef
      );
    }
    const work = sequenceWork(route.body, policy.maxRouteWork);
    if (work > policy.maxRouteWork) {
      report(
        context,
        'TW2_WORK_BUDGET_EXCEEDED',
        `Route worst-case work ${work} exceeds the ${policy.maxRouteWork} step limit.`,
        'Bounded loops and nested expressions expand beyond the target-neutral work budget.',
        'Reduce loop bounds, nesting, or handler operations.',
        route.sourceRef ?? route.body[0]?.sourceRef
      );
    }
  }
  return diagnostics;
}

export function targetCapabilityDiagnostic(input: {
  targetId: string;
  routeId: string;
  capability: string;
  sourceRef?: SourceRefV2;
}): TargetCapabilityDiagnostic {
  const diagnostic: TargetCapabilityDiagnostic = {
    severity: 'error',
    phase: 'target-capability',
    code: 'TW2_TARGET_CAPABILITY_UNSUPPORTED',
    message: `Target ${input.targetId} does not support capability ${input.capability}.`,
    routeId: input.routeId,
    targetId: input.targetId,
    reason: 'The target-neutral IR is valid, but the selected adapter cannot satisfy a declared requirement.',
    suggestion: 'Choose a capable target or remove the operation that requires this capability.'
  };
  if (input.sourceRef !== undefined) diagnostic.sourceRef = input.sourceRef;
  return diagnostic;
}

function analyzeSequence(
  statements: readonly StatementIrV2[],
  initialBindings: BindingEnvironment,
  context: ValidationContext
): FlowResult {
  let flow: FlowResult = {mayContinue: true, mayTerminate: false, bindings: initialBindings};
  for (const statement of statements) {
    if (!flow.mayContinue) {
      report(
        context,
        isTerminalResponse(statement)
          ? 'TW2_MULTIPLE_RESPONSE'
          : 'TW2_RESPONSE_AFTER_TERMINAL',
        isTerminalResponse(statement)
          ? 'A control-flow path contains more than one terminal response.'
          : 'A statement appears after a terminal response.',
        'Terminal response ends the current handler path.',
        'Remove the unreachable statement or move it before the response.',
        statement.sourceRef
      );
      continue;
    }
    const result = analyzeStatement(statement, flow.bindings, context);
    flow = {
      mayContinue: result.mayContinue,
      mayTerminate: flow.mayTerminate || result.mayTerminate,
      bindings: result.bindings
    };
  }
  return flow;
}

function analyzeStatement(
  statement: StatementIrV2,
  bindings: BindingEnvironment,
  context: ValidationContext
): FlowResult {
  if (statement.kind === 'set-header') {
    const type = validateExpression(statement.value, bindings, context);
    requireScratchScalar(type, context, statement.sourceRef, 'Response header values');
  } else if (statement.kind === 'set-handler-variable' || statement.kind === 'change-handler-variable') {
    const nameType = validateExpression(statement.name, bindings, context);
    requireScratchScalar(nameType, context, statement.sourceRef, 'Handler variable names');
    const valueType = validateExpression(statement.value, bindings, context);
    requireScratchScalar(valueType, context, statement.sourceRef, 'Handler variable values');
  } else if (statement.kind === 'delete-handler-variable') {
    requireScratchScalar(
      validateExpression(statement.name, bindings, context),
      context,
      statement.sourceRef,
      'Handler variable names'
    );
  } else if (statement.kind === 'kvs-set-text' || statement.kind === 'kvs-delete') {
    requireCapability({kind: 'key-value-store'}, context, statement.sourceRef);
    requireScratchScalar(validateExpression(statement.namespace, bindings, context), context, statement.sourceRef, 'KVS namespaces');
    requireScratchScalar(validateExpression(statement.key, bindings, context), context, statement.sourceRef, 'KVS keys');
    if (statement.kind === 'kvs-set-text') {
      requireScratchScalar(validateExpression(statement.value, bindings, context), context, statement.sourceRef, 'KVS text values');
    }
  } else if (statement.kind === 'named-value-set') {
    // The value is evaluated before the name at runtime; the order here only affects diagnostics.
    requireJsonValue(
      validateExpression(statement.value, bindings, context),
      context,
      statement.value.sourceRef ?? statement.sourceRef,
      'Structured Data named value'
    );
    requireScratchScalar(validateExpression(statement.name, bindings, context), context, statement.sourceRef, 'Structured Data names');
    if (typeof statement.schema === 'object') {
      requireSchemaInputs([statement.schema.id, statement.schema.version], bindings, context, statement.sourceRef);
    }
  } else if (statement.kind === 'schema-define') {
    requireSchemaInputs([statement.id, statement.version, statement.text], bindings, context, statement.sourceRef);
  } else if (statement.kind === 'schema-begin') {
    requireSchemaInputs([statement.id, statement.version, statement.extra], bindings, context, statement.sourceRef);
  } else if (statement.kind === 'schema-property') {
    requireSchemaInputs([statement.property, statement.type, statement.required], bindings, context, statement.sourceRef);
  } else if (statement.kind === 'schema-delete') {
    requireSchemaInputs([statement.id, statement.version], bindings, context, statement.sourceRef);
  } else if (statement.kind === 'named-value-delete') {
    requireScratchScalar(validateExpression(statement.name, bindings, context), context, statement.sourceRef, 'Structured Data names');
  } else if (statement.kind === 'record-create') {
    requireCapability({kind: 'record-store'}, context, statement.sourceRef);
    validateExpression(statement.data, bindings, context);
    declareBinding(statement.result, {kind: 'value', valueType: 'json-object'}, bindings, context, statement.sourceRef);
  } else if (statement.kind === 'record-list') {
    requireCapability({kind: 'record-store'}, context, statement.sourceRef);
    declareBinding(statement.result, {kind: 'value', valueType: 'json-array'}, bindings, context, statement.sourceRef);
  } else if (statement.kind === 'record-get') {
    requireCapability({kind: 'record-store'}, context, statement.sourceRef);
    requireScratchScalar(validateExpression(statement.id, bindings, context), context, statement.sourceRef, 'Record IDs');
    declareBinding(
      statement.result,
      {kind: 'value', valueType: {kind: 'union', members: ['null', 'json-object']}},
      bindings,
      context,
      statement.sourceRef
    );
  } else if (statement.kind === 'record-delete') {
    requireCapability({kind: 'record-store'}, context, statement.sourceRef);
    requireScratchScalar(validateExpression(statement.id, bindings, context), context, statement.sourceRef, 'Record IDs');
    declareBinding(statement.result, {kind: 'value', valueType: 'boolean'}, bindings, context, statement.sourceRef);
  } else if (statement.kind === 'asset-resolve') {
    requireCapability({kind: 'object-storage'}, context, statement.sourceRef);
    declareBinding(
      statement.result,
      {kind: 'value', valueType: {kind: 'union', members: ['null', 'binary-ref']}},
      bindings,
      context,
      statement.sourceRef
    );
  } else if (statement.kind === 'request-body-binary') {
    requireCapability({kind: 'streaming-body'}, context, statement.sourceRef);
    validateBinaryLimit(statement.maxBytes, context, statement.sourceRef);
    declareBinaryBody(statement.result, bindings, context, statement.sourceRef);
  } else if (statement.kind === 'asset-object-get') {
    requireCapability({kind: 'object-storage'}, context, statement.sourceRef);
    requireCapability({kind: 'streaming-body'}, context, statement.sourceRef);
    validateBinaryLimit(statement.maxBytes, context, statement.sourceRef);
    requireValueType(
      validateExpression(statement.ref, bindings, context),
      'binary-ref',
      context,
      statement.ref.sourceRef ?? statement.sourceRef,
      'Asset object reference'
    );
    declareBinaryBody(statement.result, bindings, context, statement.sourceRef);
  } else if (statement.kind === 'asset-object-put') {
    requireCapability({kind: 'object-storage'}, context, statement.sourceRef);
    validateBinaryLimit(statement.maxBytes, context, statement.sourceRef);
    context.binaryBodies.consume(statement.body, statement.sourceRef);
    declareBinding(statement.result, {kind: 'value', valueType: 'binary-ref'}, bindings, context, statement.sourceRef);
  } else if (statement.kind === 'asset-object-delete') {
    requireCapability({kind: 'object-storage'}, context, statement.sourceRef);
    if (statement.target.kind === 'ref') {
      requireValueType(
        validateExpression(statement.target.ref, bindings, context),
        'binary-ref',
        context,
        statement.target.ref.sourceRef ?? statement.sourceRef,
        'Asset delete reference'
      );
    }
    declareBinding(statement.result, {kind: 'value', valueType: 'boolean'}, bindings, context, statement.sourceRef);
  } else if (statement.kind === 'if') {
    const conditionType = validateExpression(statement.condition, bindings, context);
    if (!sameValueType(conditionType, 'boolean')) {
      report(
        context,
        'TW2_CONDITION_TYPE',
        'IR if condition must have boolean type.',
        'IR v2 does not infer Scratch truthiness for direct IR input.',
        'Insert an explicit boolean comparison in the frontend.',
        statement.condition.sourceRef ?? statement.sourceRef
      );
    }
    const thenContext = {...context, binaryBodies: context.binaryBodies.fork()};
    const elseContext = {...context, binaryBodies: context.binaryBodies.fork()};
    const thenFlow = analyzeSequence(statement.then, cloneBindings(bindings), thenContext);
    const elseFlow =
      statement.else === undefined
        ? {mayContinue: true, mayTerminate: false, bindings: cloneBindings(bindings)}
        : analyzeSequence(statement.else, cloneBindings(bindings), elseContext);
    context.binaryBodies.mergeBranches(thenContext.binaryBodies, elseContext.binaryBodies);
    return mergeBranchFlows(bindings, thenFlow, elseFlow, context, statement.sourceRef);
  } else if (statement.kind === 'bounded-loop' || statement.kind === 'json-for-each') {
    const nextDepth = context.loopDepth + 1;
    if (statement.kind === 'json-for-each') {
      requireJsonValue(
        validateExpression(statement.root, bindings, context),
        context,
        statement.root.sourceRef ?? statement.sourceRef,
        'Structured Data for-each root'
      );
      if (context.iterationLoopIds.has(statement.loopId)) {
        report(
          context,
          'TW2_BINDING_DUPLICATE',
          `Iteration loop ID ${statement.loopId} is already active.`,
          'Nested Structured Data loops require distinct lexical IDs.',
          'Generate a unique loop ID from the source block.',
          statement.sourceRef
        );
      }
    }
    // The project chooses the bound of a for-each; the route work budget still applies to it.
    const [minimum, maximum] =
      statement.kind === 'json-for-each' ? [1, Number.MAX_SAFE_INTEGER] : [0, context.policy.maxLoopIterations];
    if (
      !Number.isSafeInteger(statement.maxIterations) ||
      statement.maxIterations < minimum ||
      statement.maxIterations > maximum
    ) {
      report(
        context,
        'TW2_LOOP_BOUND_INVALID',
        `Loop maxIterations must be an integer from ${minimum} to ${maximum}.`,
        'Server loops require a statically proven finite bound.',
        'Use a literal bound within the supported range.',
        statement.sourceRef
      );
    }
    if (nextDepth > context.policy.maxLoopNesting) {
      report(
        context,
        'TW2_LOOP_NESTING_EXCEEDED',
        `Loop nesting exceeds the ${context.policy.maxLoopNesting} level limit.`,
        'Deeply nested bounded loops can still create excessive work.',
        'Flatten the iteration or split the handler.',
        statement.sourceRef
      );
    }
    const iterationLoopIds =
      statement.kind === 'json-for-each'
        ? new Set([...context.iterationLoopIds, statement.loopId])
        : context.iterationLoopIds;
    const loopBodies = context.binaryBodies.fork();
    analyzeSequence(statement.body, cloneBindings(bindings), {
      ...context,
      loopDepth: nextDepth,
      iterationLoopIds,
      binaryBodies: loopBodies
    });
    context.binaryBodies.absorbPossibleExecution(loopBodies, statement.maxIterations, statement.sourceRef);
  } else if (isTerminalResponse(statement)) {
    if (statement.kind === 'respond') validateExpression(statement.body, bindings, context);
    else if (statement.kind === 'respond-binary') {
      requireCapability({kind: 'streaming-body'}, context, statement.sourceRef);
      context.binaryBodies.consume(statement.body, statement.sourceRef);
    } else {
      requireCapability({kind: 'named-body-provider'}, context, statement.sourceRef);
      validateBinaryLimit(statement.maxBytes, context, statement.sourceRef);
      if (!context.featureFlags.namedResponseBody) {
        report(
          context,
          'TW2_NAMED_RESPONSE_BODY_DISABLED',
          'Named response body is disabled.',
          'The experimental named body provider contract is protected by a startup-fixed feature flag.',
          'Enable namedResponseBody explicitly for this compiler invocation or use an existing response operation.',
          statement.sourceRef
        );
      }
    }
    if (context.loopDepth > 0) {
      report(
        context,
        'TW2_RESPONSE_IN_LOOP',
        'Terminal response is not allowed inside a loop.',
        'A loop can execute zero or multiple times, so response cardinality would be ambiguous.',
        'Move the response after the outermost loop.',
        statement.sourceRef
      );
    }
    return {mayContinue: false, mayTerminate: true, bindings};
  }
  return {mayContinue: true, mayTerminate: false, bindings};
}

function isTerminalResponse(
  statement: StatementIrV2
): statement is Extract<StatementIrV2, {kind: 'respond' | 'respond-binary' | 'respond-named-body'}> {
  return statement.kind === 'respond' || statement.kind === 'respond-binary' || statement.kind === 'respond-named-body';
}

function declareBinaryBody(
  declaration: BindingDeclarationV2,
  bindings: BindingEnvironment,
  context: ValidationContext,
  sourceRef?: SourceRefV2
): void {
  const alreadyDeclared = bindings.has(declaration.id);
  declareBinding(declaration, {kind: 'resource', resourceType: 'binary-body'}, bindings, context, sourceRef);
  if (!alreadyDeclared) context.binaryBodies.declare(declaration.id, sourceRef);
}

function validateBinaryLimit(
  value: number,
  context: ValidationContext,
  sourceRef?: SourceRefV2
): void {
  if (Number.isSafeInteger(value) && value >= 1 && value <= context.policy.maxBinaryBytes) return;
  report(
    context,
    'TW2_BINARY_LIMIT_INVALID',
    `Binary maxBytes must be an integer from 1 to ${context.policy.maxBinaryBytes}.`,
    'Every binary source or sink requires a static limit within compiler policy.',
    'Use a smaller literal maxBytes value.',
    sourceRef
  );
}

function validateExpression(
  expression: ExpressionIrV2,
  bindings: ReadonlyMap<string, BindingTypeV2>,
  context: ValidationContext
): ValueTypeV2 {
  if (expression.kind === 'request' && expression.source === 'client-address') {
    requireCapability({kind: 'request-metadata', field: 'client-address'}, context, expression.sourceRef);
  }
  if (expression.kind === 'concat') {
    const left = validateExpression(expression.left, bindings, context);
    const right = validateExpression(expression.right, bindings, context);
    requireScalarOperands([left, right], context, expression.sourceRef);
  }
  if (expression.kind === 'scratch-operator' || expression.kind === 'html-build') {
    const types = expression.inputs.map((input) => validateExpression(input, bindings, context));
    requireScalarOperands(types, context, expression.sourceRef);
  }
  if (expression.kind === 'handler-variable' || expression.kind === 'handler-variable-exists') {
    requireScratchScalar(
      validateExpression(expression.name, bindings, context),
      context,
      expression.sourceRef,
      'Handler variable names'
    );
  }
  if (expression.kind === 'kvs-get-text' || expression.kind === 'kvs-has' || expression.kind === 'kvs-list-keys') {
    requireCapability({kind: 'key-value-store'}, context, expression.sourceRef);
    requireScratchScalar(
      validateExpression(expression.namespace, bindings, context),
      context,
      expression.sourceRef,
      'KVS namespaces'
    );
    if (expression.kind !== 'kvs-list-keys') {
      requireScratchScalar(validateExpression(expression.key, bindings, context), context, expression.sourceRef, 'KVS keys');
    }
  }
  if (expression.kind === 'json-text-coerce') {
    requireValueType(
      validateExpression(expression.input, bindings, context),
      'string',
      context,
      expression.sourceRef,
      'json-text coercion input'
    );
  }
  if (expression.kind === 'json-parse' || expression.kind === 'json-is-valid') {
    requireValueType(
      validateExpression(expression.text, bindings, context),
      'json-text',
      context,
      expression.sourceRef,
      'Structured Data JSON text input'
    );
  }
  if (expression.kind === 'json-stringify') {
    requireJsonValue(
      validateExpression(expression.value, bindings, context),
      context,
      expression.sourceRef,
      'Structured Data serialization input'
    );
  }
  if (
    expression.kind === 'json-get' ||
    expression.kind === 'json-has' ||
    expression.kind === 'json-delete' ||
    expression.kind === 'json-keys' ||
    expression.kind === 'json-length' ||
    expression.kind === 'json-type'
  ) {
    requireJsonValue(
      validateExpression(expression.root, bindings, context),
      context,
      expression.sourceRef,
      'Structured Data root'
    );
  }
  if (expression.kind === 'json-set') {
    requireJsonValue(
      validateExpression(expression.root, bindings, context),
      context,
      expression.sourceRef,
      'Structured Data root'
    );
    requireJsonValue(
      validateExpression(expression.value, bindings, context),
      context,
      expression.sourceRef,
      'Structured Data replacement'
    );
  }
  if (expression.kind === 'json-copy' || expression.kind === 'json-insert' || expression.kind === 'json-swap') {
    if (expression.kind !== 'json-swap') {
      requireJsonValue(validateExpression(expression.value, bindings, context), context, expression.sourceRef, 'Structured Data item');
    }
    requireJsonValue(validateExpression(expression.root, bindings, context), context, expression.sourceRef, 'Structured Data root');
    const positions =
      expression.kind === 'json-swap'
        ? [expression.a, expression.b]
        : expression.kind === 'json-insert' && expression.index !== undefined
          ? [expression.index]
          : [];
    for (const position of positions) {
      requireScratchScalar(validateExpression(position, bindings, context), context, expression.sourceRef, 'Structured Data indexes');
    }
  }
  if (expression.kind === 'structured-attempt') {
    const type = validateExpression(expression.value, bindings, context);
    requireValueType(
      type === 'number' ? STRUCTURED_ATTEMPT_NUMBER_V2 : type,
      expression.valueType,
      context,
      expression.sourceRef,
      'Structured Data block'
    );
  }
  if (expression.kind === 'schema-exists') {
    requireSchemaInputs([expression.id, expression.version], bindings, context, expression.sourceRef);
  }
  if (
    expression.kind === 'named-value' ||
    expression.kind === 'named-value-exists' ||
    expression.kind === 'named-value-schema'
  ) {
    requireScratchScalar(
      validateExpression(expression.name, bindings, context),
      context,
      expression.sourceRef,
      'Structured Data names'
    );
  }
  if (expression.kind === 'structured-decode') {
    requireScratchScalar(
      validateExpression(expression.text, bindings, context),
      context,
      expression.sourceRef,
      'Structured Data decode text'
    );
  }
  if (expression.kind === 'json-scalar-text' || expression.kind === 'yaml-stringify') {
    requireJsonValue(
      validateExpression(expression.value, bindings, context),
      context,
      expression.sourceRef,
      'Structured Data text input'
    );
  }
  if (
    expression.kind === 'iteration-key' ||
    expression.kind === 'iteration-index' ||
    expression.kind === 'iteration-value'
  ) {
    if (!context.iterationLoopIds.has(expression.loopId)) {
      report(
        context,
        'TW2_ITERATION_CONTEXT_REQUIRED',
        `Iteration reporter references inactive loop ${expression.loopId}.`,
        'Iteration reporters are valid only inside the lexical body of their Structured Data loop.',
        'Bind the reporter to the nearest enclosing json-for-each loop.',
        expression.sourceRef
      );
    }
  }
  if (expression.kind === 'binding') {
    const declared = bindings.get(expression.binding);
    if (declared === undefined) {
      report(
        context,
        'TW2_BINDING_UNDECLARED',
        `Binding ${expression.binding} is not declared in this lexical scope.`,
        'Typed bindings are compiler-assigned and scoped to their declaring control-flow region.',
        'Use the binding only after its producer and inside the same lexical scope.',
        expression.sourceRef
      );
    } else if (declared.kind !== 'value' || !sameValueType(declared.valueType, expression.valueType)) {
      report(
        context,
        'TW2_BINDING_TYPE_MISMATCH',
        `Binding ${expression.binding} does not match the expression value type.`,
        'Value bindings and resource bindings are distinct and cannot be substituted.',
        'Use the declared value type, or pass a binary-body only to a resource consumer.',
        expression.sourceRef
      );
    }
  }
  return expression.valueType;
}

function requireSchemaInputs(
  inputs: readonly ExpressionIrV2[],
  bindings: ReadonlyMap<string, BindingTypeV2>,
  context: ValidationContext,
  sourceRef: SourceRefV2 | undefined
): void {
  for (const input of inputs) {
    requireScratchScalar(validateExpression(input, bindings, context), context, sourceRef, 'Structured Data schema inputs');
  }
}

function declareBinding(
  declaration: BindingDeclarationV2,
  expected: BindingTypeV2,
  bindings: BindingEnvironment,
  context: ValidationContext,
  sourceRef?: SourceRefV2
): void {
  if (bindings.has(declaration.id)) {
    report(
      context,
      'TW2_BINDING_DUPLICATE',
      `Binding ${declaration.id} is already declared in this scope.`,
      'Compiler-generated binding IDs must be unique along a control-flow path.',
      'Allocate a new lexical binding ID.',
      sourceRef
    );
    return;
  }
  if (!sameBindingType(declaration.type, expected)) {
    report(
      context,
      'TW2_BINDING_TYPE_MISMATCH',
      `Binding ${declaration.id} has an invalid result type for its producer.`,
      'The declared binding type must match the operation result contract.',
      'Use the producer result type defined by IR v2.',
      sourceRef
    );
  }
  bindings.set(declaration.id, expected);
}

function mergeBranchFlows(
  base: BindingEnvironment,
  thenFlow: FlowResult,
  elseFlow: FlowResult,
  context: ValidationContext,
  sourceRef?: SourceRefV2
): FlowResult {
  const mayContinue = thenFlow.mayContinue || elseFlow.mayContinue;
  const mayTerminate = thenFlow.mayTerminate || elseFlow.mayTerminate;
  if (!mayContinue) return {mayContinue, mayTerminate, bindings: cloneBindings(base)};
  if (thenFlow.mayContinue && !elseFlow.mayContinue) return {mayContinue, mayTerminate, bindings: thenFlow.bindings};
  if (!thenFlow.mayContinue && elseFlow.mayContinue) return {mayContinue, mayTerminate, bindings: elseFlow.bindings};

  const merged = cloneBindings(base);
  const names = new Set([...thenFlow.bindings.keys(), ...elseFlow.bindings.keys()]);
  for (const name of names) {
    if (base.has(name)) continue;
    const thenType = thenFlow.bindings.get(name);
    const elseType = elseFlow.bindings.get(name);
    if (thenType === undefined || elseType === undefined || !sameBindingType(thenType, elseType)) {
      report(
        context,
        'TW2_BRANCH_BINDING_MISMATCH',
        `Binding ${name} is not declared with the same type in both continuing branches.`,
        'A binding used after an if must exist consistently on every path that reaches the merge point.',
        'Declare matching bindings in both branches or keep their use inside each branch.',
        sourceRef
      );
      continue;
    }
    merged.set(name, thenType);
  }
  return {mayContinue, mayTerminate, bindings: merged};
}

function requireCapability(
  capability: CapabilityRequirementV2,
  context: ValidationContext,
  sourceRef?: SourceRefV2
): void {
  const key = capabilityKey(capability);
  if (context.capabilities.has(key)) return;
  report(
    context,
    'TW2_CAPABILITY_MISSING',
    `IR operation requires undeclared capability ${key}.`,
    'Target-neutral capability requirements must be complete before adapter selection.',
    'Add the logical capability to IR.capabilities.',
    sourceRef
  );
}

/** Scratch casts a number or a boolean to text by itself, but a list or a file has no text of its own. */
function requireScalarOperands(
  types: readonly ValueTypeV2[],
  context: ValidationContext,
  sourceRef: SourceRefV2 | undefined
): void {
  if (types.every(isScratchScalar)) return;
  report(
    context,
    'TW2_BINDING_TYPE_MISMATCH',
    'Operands must be text, numbers or booleans.',
    'IR v2 does not apply implicit JSON or binary coercion.',
    'Serialize or convert each operand explicitly.',
    sourceRef
  );
}

/** json-text is a string at runtime, so it is Scratch text wherever a scalar is cast to a string. */
function isScratchScalar(type: ValueTypeV2): boolean {
  return valueTypeMembers(type).every(
    (member) => member === 'string' || member === 'json-text' || member === 'number' || member === 'boolean'
  );
}

function requireScratchScalar(
  type: ValueTypeV2,
  context: ValidationContext,
  sourceRef: SourceRefV2 | undefined,
  subject: string
): void {
  if (isScratchScalar(type)) return;
  report(
    context,
    'TW2_HANDLER_VARIABLE_TYPE',
    `${subject} must use a Scratch-compatible scalar value.`,
    'JSON, binary-ref, and resource state belong in typed lexical bindings.',
    'Convert to a scalar or use a compiler-generated typed binding.',
    sourceRef
  );
}

function requireValueType(
  actual: ValueTypeV2,
  expected: ValueTypeV2,
  context: ValidationContext,
  sourceRef: SourceRefV2 | undefined,
  subject: string
): void {
  if (sameValueType(actual, expected)) return;
  report(
    context,
    'TW2_BINDING_TYPE_MISMATCH',
    `${subject} has an incompatible value type.`,
    'IR v2 keeps json-text and typed JSON values as distinct nominal boundaries.',
    'Insert the required parse, serialize, or json-text coercion node.',
    sourceRef
  );
}

function requireJsonValue(
  actual: ValueTypeV2,
  context: ValidationContext,
  sourceRef: SourceRefV2 | undefined,
  subject: string
): void {
  const allowed = new Set(['null', 'boolean', 'number', 'string', 'json-array', 'json-object']);
  if (valueTypeMembers(actual).every((member) => allowed.has(member))) return;
  report(
    context,
    'TW2_BINDING_TYPE_MISMATCH',
    `${subject} must be a typed JSON value.`,
    'json-text and binary references cannot be used as parsed JSON values.',
    'Parse json-text before using the value in a Structured Data operation.',
    sourceRef
  );
}

function sequenceWork(statements: readonly StatementIrV2[], limit: number): number {
  let total = 0;
  for (const statement of statements) {
    total = saturatedAdd(total, statementWork(statement, limit), limit);
  }
  return total;
}

function statementWork(statement: StatementIrV2, limit: number): number {
  if (statement.kind === 'if') {
    const branches = Math.max(sequenceWork(statement.then, limit), sequenceWork(statement.else ?? [], limit));
    return saturatedAdd(saturatedAdd(1, expressionWork(statement.condition, limit), limit), branches, limit);
  }
  if (statement.kind === 'bounded-loop' || statement.kind === 'json-for-each') {
    const rootWork = statement.kind === 'json-for-each' ? expressionWork(statement.root, limit) : 0;
    return saturatedAdd(
      saturatedAdd(1, rootWork, limit),
      saturatedMultiply(statement.maxIterations, sequenceWork(statement.body, limit), limit),
      limit
    );
  }
  let work = 1;
  if (statement.kind === 'set-header') work = saturatedAdd(work, expressionWork(statement.value, limit), limit);
  if (statement.kind === 'set-handler-variable' || statement.kind === 'change-handler-variable') {
    work = saturatedAdd(work, expressionWork(statement.name, limit), limit);
    work = saturatedAdd(work, expressionWork(statement.value, limit), limit);
  }
  if (statement.kind === 'delete-handler-variable') work = saturatedAdd(work, expressionWork(statement.name, limit), limit);
  if (statement.kind === 'kvs-set-text' || statement.kind === 'kvs-delete') {
    work = saturatedAdd(work, expressionWork(statement.namespace, limit), limit);
    work = saturatedAdd(work, expressionWork(statement.key, limit), limit);
    if (statement.kind === 'kvs-set-text') work = saturatedAdd(work, expressionWork(statement.value, limit), limit);
  }
  if (statement.kind === 'named-value-set') {
    work = saturatedAdd(work, expressionWork(statement.name, limit), limit);
    work = saturatedAdd(work, expressionWork(statement.value, limit), limit);
    if (typeof statement.schema === 'object') {
      work = inputsWork([statement.schema.id, statement.schema.version], work, limit);
    }
  }
  if (statement.kind === 'schema-define') work = inputsWork([statement.id, statement.version, statement.text], work, limit);
  if (statement.kind === 'schema-begin') work = inputsWork([statement.id, statement.version, statement.extra], work, limit);
  if (statement.kind === 'schema-property') {
    work = inputsWork([statement.property, statement.type, statement.required], work, limit);
  }
  if (statement.kind === 'schema-delete') work = inputsWork([statement.id, statement.version], work, limit);
  if (statement.kind === 'named-value-delete') work = saturatedAdd(work, expressionWork(statement.name, limit), limit);
  if (statement.kind === 'record-create') work = saturatedAdd(work, expressionWork(statement.data, limit), limit);
  if (statement.kind === 'record-get' || statement.kind === 'record-delete') {
    work = saturatedAdd(work, expressionWork(statement.id, limit), limit);
  }
  if (statement.kind === 'respond') work = saturatedAdd(work, expressionWork(statement.body, limit), limit);
  return work;
}

function expressionWork(expression: ExpressionIrV2, limit: number): number {
  if (expression.kind === 'scratch-operator' || expression.kind === 'html-build') return inputsWork(expression.inputs, 1, limit);
  if (expression.kind === 'concat') {
    return saturatedAdd(
      saturatedAdd(1, expressionWork(expression.left, limit), limit),
      expressionWork(expression.right, limit),
      limit
    );
  }
  if (expression.kind === 'handler-variable' || expression.kind === 'handler-variable-exists') {
    return saturatedAdd(1, expressionWork(expression.name, limit), limit);
  }
  if (expression.kind === 'kvs-get-text' || expression.kind === 'kvs-has') {
    return saturatedAdd(
      saturatedAdd(1, expressionWork(expression.namespace, limit), limit),
      expressionWork(expression.key, limit),
      limit
    );
  }
  if (expression.kind === 'kvs-list-keys') {
    return saturatedAdd(1, expressionWork(expression.namespace, limit), limit);
  }
  if (expression.kind === 'json-text-coerce') {
    return saturatedAdd(1, expressionWork(expression.input, limit), limit);
  }
  if (expression.kind === 'json-parse' || expression.kind === 'json-is-valid') {
    return saturatedAdd(1, expressionWork(expression.text, limit), limit);
  }
  if (expression.kind === 'json-stringify') {
    return saturatedAdd(1, expressionWork(expression.value, limit), limit);
  }
  if (
    expression.kind === 'json-get' ||
    expression.kind === 'json-has' ||
    expression.kind === 'json-delete' ||
    expression.kind === 'json-keys' ||
    expression.kind === 'json-length' ||
    expression.kind === 'json-type'
  ) {
    return saturatedAdd(1, expressionWork(expression.root, limit), limit);
  }
  if (expression.kind === 'json-set') {
    return saturatedAdd(
      saturatedAdd(1, expressionWork(expression.root, limit), limit),
      expressionWork(expression.value, limit),
      limit
    );
  }
  if (expression.kind === 'schema-exists') return inputsWork([expression.id, expression.version], 1, limit);
  if (
    expression.kind === 'named-value' ||
    expression.kind === 'named-value-exists' ||
    expression.kind === 'named-value-schema'
  ) {
    return saturatedAdd(1, expressionWork(expression.name, limit), limit);
  }
  if (expression.kind === 'structured-decode') return saturatedAdd(1, expressionWork(expression.text, limit), limit);
  if (expression.kind === 'json-copy' || expression.kind === 'json-insert' || expression.kind === 'json-swap') {
    const inputs =
      expression.kind === 'json-swap'
        ? [expression.a, expression.b]
        : expression.kind === 'json-insert' && expression.index !== undefined
          ? [expression.value, expression.index]
          : [expression.value];
    return inputsWork(inputs, saturatedAdd(1, expressionWork(expression.root, limit), limit), limit);
  }
  // The attempt is not work of its own, so that a setting on a block does not use up the budget.
  if (expression.kind === 'structured-attempt') return expressionWork(expression.value, limit);
  if (expression.kind === 'json-scalar-text' || expression.kind === 'yaml-stringify') {
    return saturatedAdd(1, expressionWork(expression.value, limit), limit);
  }
  return 1;
}

function inputsWork(inputs: readonly ExpressionIrV2[], initial: number, limit: number): number {
  return inputs.reduce((work, input) => saturatedAdd(work, expressionWork(input, limit), limit), initial);
}

function saturatedAdd(left: number, right: number, limit: number): number {
  return left > limit || right > limit || left + right > limit ? limit + 1 : left + right;
}

function saturatedMultiply(left: number, right: number, limit: number): number {
  if (left < 0 || right < 0 || left > limit || right > limit || left * right > limit) return limit + 1;
  return left * right;
}

function capabilityKey(capability: CapabilityRequirementV2): string {
  if (
    capability.kind === 'record-store' ||
    capability.kind === 'key-value-store' ||
    capability.kind === 'object-storage' ||
    capability.kind === 'streaming-body' ||
    capability.kind === 'named-body-provider'
  ) {
    return capability.kind;
  }
  return `${capability.kind}:${capability.kind === 'auth' ? capability.scheme : capability.field}`;
}

function cloneBindings(bindings: ReadonlyMap<string, BindingTypeV2>): BindingEnvironment {
  return new Map(bindings);
}

function sameBindingType(left: BindingTypeV2, right: BindingTypeV2): boolean {
  if (left.kind !== right.kind) return false;
  return left.kind === 'resource'
    ? right.kind === 'resource' && left.resourceType === right.resourceType
    : right.kind === 'value' && sameValueType(left.valueType, right.valueType);
}

function sameValueType(left: ValueTypeV2, right: ValueTypeV2): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function valueTypeMembers(type: ValueTypeV2): readonly string[] {
  return typeof type === 'string' ? [type] : type.members;
}

function report(
  context: ValidationContext,
  code: ServerSubsetDiagnosticCode,
  message: string,
  reason: string,
  suggestion: string,
  sourceRef?: SourceRefV2
): void {
  const diagnostic: TargetNeutralDiagnostic = {
    severity: 'error',
    phase: 'target-neutral',
    code,
    message,
    routeId: context.route.id,
    reason,
    suggestion
  };
  if (sourceRef !== undefined) diagnostic.sourceRef = sourceRef;
  context.diagnostics.push(diagnostic);
}
