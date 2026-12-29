import type {HtmlOperation} from '../../html-builder.js';
import type {ScratchOperatorV2} from './operators.js';

export const DEPLOY_IR_V2_VERSION = 2 as const;

export const IR_V2_EXPRESSION_KINDS = [
  'literal',
  'request',
  'request-value',
  'concat',
  'scratch-operator',
  'html-build',
  'handler-variable',
  'handler-variable-exists',
  'handler-variable-names',
  'kvs-get-text',
  'kvs-has',
  'kvs-list-keys',
  'binding',
  'json-text-coerce',
  'json-parse',
  'json-stringify',
  'json-is-valid',
  'json-get',
  'json-has',
  'json-set',
  'json-delete',
  'json-keys',
  'json-length',
  'json-type',
  'json-insert',
  'json-swap',
  'json-copy',
  'iteration-key',
  'iteration-index',
  'iteration-value',
  'named-value',
  'named-value-exists',
  'structured-decode',
  'json-scalar-text',
  'yaml-stringify',
  'named-value-schema',
  'schema-exists',
  'structured-attempt'
] as const;

export const IR_V2_STATEMENT_KINDS = [
  'set-status',
  'set-header',
  'remove-header',
  'set-handler-variable',
  'change-handler-variable',
  'delete-handler-variable',
  'clear-handler-variables',
  'kvs-set-text',
  'kvs-delete',
  'record-create',
  'record-list',
  'record-get',
  'record-delete',
  'asset-resolve',
  'request-body-binary',
  'asset-object-get',
  'asset-object-put',
  'asset-object-delete',
  'if',
  'bounded-loop',
  'json-for-each',
  'named-value-set',
  'named-value-delete',
  'schema-define',
  'schema-begin',
  'schema-property',
  'schema-commit',
  'schema-delete',
  'respond-binary',
  'respond-named-body',
  'respond'
] as const;

export type EffectKindV2 =
  | 'response-write'
  | 'handler-state-write'
  | 'record-read'
  | 'record-write'
  | 'key-value-read'
  | 'key-value-write'
  | 'object-read'
  | 'object-write'
  | 'binary-consume'
  | 'control';

export const IR_V2_STATEMENT_EFFECTS = {
  'set-status': ['response-write'],
  'set-header': ['response-write'],
  'remove-header': ['response-write'],
  'set-handler-variable': ['handler-state-write'],
  'change-handler-variable': ['handler-state-write'],
  'delete-handler-variable': ['handler-state-write'],
  'clear-handler-variables': ['handler-state-write'],
  'kvs-set-text': ['key-value-write'],
  'kvs-delete': ['key-value-write'],
  'record-create': ['record-write'],
  'record-list': ['record-read'],
  'record-get': ['record-read'],
  'record-delete': ['record-write'],
  'asset-resolve': ['object-read'],
  'request-body-binary': ['control'],
  'asset-object-get': ['object-read'],
  'asset-object-put': ['object-write', 'binary-consume'],
  'asset-object-delete': ['object-write'],
  if: ['control'],
  'bounded-loop': ['control'],
  'json-for-each': ['control'],
  // Named values live in the same request-local store lifetime as handler variables.
  'named-value-set': ['handler-state-write'],
  'named-value-delete': ['handler-state-write'],
  // So do the schemas and the one schema being assembled.
  'schema-define': ['handler-state-write'],
  'schema-begin': ['handler-state-write'],
  'schema-property': ['handler-state-write'],
  'schema-commit': ['handler-state-write'],
  'schema-delete': ['handler-state-write'],
  'respond-binary': ['response-write', 'binary-consume'],
  'respond-named-body': ['response-write'],
  respond: ['response-write']
} as const satisfies Record<(typeof IR_V2_STATEMENT_KINDS)[number], readonly EffectKindV2[]>;

export type JsonPrimitive = null | boolean | number | string;
export type JsonValue = JsonPrimitive | JsonValue[] | {[key: string]: JsonValue};

export interface BinaryRefDescriptorV2 {
  namespace: string;
  key: string;
  contentType?: string;
  size?: number;
  integrity?: `sha256:${string}`;
  revision?: string;
}

export interface BinaryLocatorV2 {
  namespace: string;
  key: string;
}

export interface BinaryMetadataV2 {
  contentType?: string;
  size?: number;
  integrity?: `sha256:${string}`;
  revision?: string;
}

export type BinaryDeleteTargetV2 =
  | {kind: 'ref'; ref: ExpressionIrV2}
  | {kind: 'locator'; locator: BinaryLocatorV2};

export type BinaryContentDispositionV2 =
  | {kind: 'inline'}
  | {kind: 'attachment'; filename: string};

export type NamedDataKindV2 = 'structured' | 'document' | 'binary' | 'asset';
export type NamedDataScopeV2 = 'target' | 'project';
export type NamedBodyRepresentationV2 = 'json' | 'yaml' | 'html' | 'markdown' | 'raw';

/** Structured Data codec formats. */
export type StructuredDecodeFormatV2 = 'json' | 'yaml';

/**
 * What a failed Structured Data block does, as chosen on the block since 0.17: only the block is
 * skipped, or the script ends. A node without it ends the script, as every block did before 0.17.
 */
export type StructuredFailureModeV2 = 'continue' | 'stop';

/** The identity a schema is registered under. Both parts may be any Scratch text. */
export interface SchemaReferenceV2 {
  id: ExpressionIrV2;
  version: ExpressionIrV2;
}

/**
 * What a named-value write does with the binding's schema: `drop` (`parse`) removes it, `keep` (a path
 * update) checks the new value against it, and a reference checks the value and binds that schema.
 */
export type NamedValueSchemaPolicyV2 = 'drop' | 'keep' | SchemaReferenceV2;

export interface NamedDataReferenceV2 {
  namespace: string;
  name: string;
  kind: NamedDataKindV2;
  scope: NamedDataScopeV2;
}

export type AtomicValueTypeV2 =
  | 'null'
  | 'boolean'
  | 'number'
  | 'string'
  | 'json-text'
  | 'json-array'
  | 'json-object'
  | 'binary-ref';

export type ValueTypeV2 =
  | AtomicValueTypeV2
  | {kind: 'union'; members: AtomicValueTypeV2[]};

export type JsonValueTypeV2 = {
  kind: 'union';
  members: ['null', 'boolean', 'number', 'string', 'json-array', 'json-object'];
};

export const JSON_VALUE_TYPE_V2: JsonValueTypeV2 = {
  kind: 'union',
  members: ['null', 'boolean', 'number', 'string', 'json-array', 'json-object']
};

export type ResourceTypeV2 = 'binary-body';

export type BindingTypeV2 =
  | {kind: 'value'; valueType: ValueTypeV2}
  | {kind: 'resource'; resourceType: ResourceTypeV2};

export interface BindingDeclarationV2 {
  id: string;
  type: BindingTypeV2;
}

export interface SourceRefV2 {
  targetIndex: number;
  targetName: string;
  blockId: string;
  opcode: string;
  input?: string;
}

export type PathSegmentV2 =
  | {kind: 'key'; value: string}
  | {kind: 'index'; value: number};

export type ExpressionIrV2 =
  | {
      kind: 'literal';
      valueType: Exclude<AtomicValueTypeV2, 'binary-ref'>;
      value: JsonValue;
      sourceRef?: SourceRefV2;
    }
  | {kind: 'literal'; valueType: 'binary-ref'; value: BinaryRefDescriptorV2; sourceRef?: SourceRefV2}
  | {
      kind: 'request';
      valueType: 'string';
      source: 'method' | 'path' | 'url' | 'body-text' | 'content-type' | 'client-address' | 'request-id';
      sourceRef?: SourceRefV2;
    }
  | {
      kind: 'request-value';
      valueType: 'string';
      source: 'query' | 'path-param' | 'header';
      name: string;
      sourceRef?: SourceRefV2;
    }
  | {
      kind: 'concat';
      valueType: 'string';
      left: ExpressionIrV2;
      right: ExpressionIrV2;
      sourceRef?: SourceRefV2;
    }
  /** One of Scratch's own reporters, with Scratch's casts. Its inputs are scalars. */
  | {
      kind: 'scratch-operator';
      valueType: 'number' | 'boolean' | 'string';
      operator: ScratchOperatorV2;
      inputs: ExpressionIrV2[];
      sourceRef?: SourceRefV2;
    }
  /** One block of the HTML builder. It reports a handle, or the HTML for `render` and `document`. */
  | {kind: 'html-build'; valueType: 'string'; operation: HtmlOperation; inputs: ExpressionIrV2[]; sourceRef?: SourceRefV2}
  | {
      kind: 'handler-variable';
      valueType: {kind: 'union'; members: ['number', 'string']};
      name: ExpressionIrV2;
      sourceRef?: SourceRefV2;
    }
  | {
      kind: 'handler-variable-exists';
      valueType: 'boolean';
      name: ExpressionIrV2;
      sourceRef?: SourceRefV2;
    }
  | {kind: 'handler-variable-names'; valueType: 'string'; sourceRef?: SourceRefV2}
  | {
      kind: 'kvs-get-text';
      valueType: 'string';
      namespace: ExpressionIrV2;
      key: ExpressionIrV2;
      sourceRef?: SourceRefV2;
    }
  | {
      kind: 'kvs-has';
      valueType: 'boolean';
      namespace: ExpressionIrV2;
      key: ExpressionIrV2;
      sourceRef?: SourceRefV2;
    }
  | {
      kind: 'kvs-list-keys';
      valueType: 'json-text';
      namespace: ExpressionIrV2;
      sourceRef?: SourceRefV2;
    }
  | {
      kind: 'binding';
      valueType: ValueTypeV2;
      binding: string;
      sourceRef?: SourceRefV2;
    }
  | {kind: 'json-text-coerce'; valueType: 'json-text'; input: ExpressionIrV2; sourceRef?: SourceRefV2}
  | {kind: 'json-parse'; valueType: JsonValueTypeV2; text: ExpressionIrV2; sourceRef?: SourceRefV2}
  | {kind: 'json-stringify'; valueType: 'json-text'; value: ExpressionIrV2; sourceRef?: SourceRefV2}
  | {kind: 'json-is-valid'; valueType: 'boolean'; text: ExpressionIrV2; sourceRef?: SourceRefV2}
  | {
      kind: 'json-get';
      valueType: JsonValueTypeV2;
      root: ExpressionIrV2;
      path: PathSegmentV2[];
      sourceRef?: SourceRefV2;
    }
  | {
      kind: 'json-has';
      valueType: 'boolean';
      root: ExpressionIrV2;
      path: PathSegmentV2[];
      sourceRef?: SourceRefV2;
    }
  | {
      kind: 'json-set';
      valueType: JsonValueTypeV2;
      root: ExpressionIrV2;
      path: PathSegmentV2[];
      value: ExpressionIrV2;
      sourceRef?: SourceRefV2;
    }
  | {
      kind: 'json-delete';
      valueType: JsonValueTypeV2;
      root: ExpressionIrV2;
      path: PathSegmentV2[];
      sourceRef?: SourceRefV2;
    }
  | {
      kind: 'json-keys';
      valueType: 'json-array';
      root: ExpressionIrV2;
      path: PathSegmentV2[];
      sourceRef?: SourceRefV2;
    }
  | {
      kind: 'json-length';
      valueType: 'number';
      root: ExpressionIrV2;
      path: PathSegmentV2[];
      sourceRef?: SourceRefV2;
    }
  | {
      kind: 'json-type';
      valueType: 'string';
      root: ExpressionIrV2;
      path: PathSegmentV2[];
      sourceRef?: SourceRefV2;
    }
  /** Array edits evaluate in the order of their fields, and check the codec limits on the result. */
  | {
      kind: 'json-insert';
      valueType: JsonValueTypeV2;
      value: ExpressionIrV2;
      root: ExpressionIrV2;
      path: PathSegmentV2[];
      /** Left out to append. */
      index?: ExpressionIrV2;
      sourceRef?: SourceRefV2;
    }
  | {
      kind: 'json-swap';
      valueType: JsonValueTypeV2;
      root: ExpressionIrV2;
      path: PathSegmentV2[];
      a: ExpressionIrV2;
      b: ExpressionIrV2;
      sourceRef?: SourceRefV2;
    }
  /** Like json-set, but `value` is evaluated before `root`, and the result has the codec limits. */
  | {
      kind: 'json-copy';
      valueType: JsonValueTypeV2;
      value: ExpressionIrV2;
      root: ExpressionIrV2;
      path: PathSegmentV2[];
      sourceRef?: SourceRefV2;
    }
  | {kind: 'iteration-key'; valueType: 'string'; loopId: string; sourceRef?: SourceRefV2}
  | {kind: 'iteration-index'; valueType: 'number'; loopId: string; sourceRef?: SourceRefV2}
  | {kind: 'iteration-value'; valueType: JsonValueTypeV2; loopId: string; sourceRef?: SourceRefV2}
  | {kind: 'named-value'; valueType: JsonValueTypeV2; name: ExpressionIrV2; sourceRef?: SourceRefV2}
  | {kind: 'named-value-exists'; valueType: 'boolean'; name: ExpressionIrV2; sourceRef?: SourceRefV2}
  | {
      kind: 'structured-decode';
      valueType: JsonValueTypeV2;
      format: StructuredDecodeFormatV2;
      text: ExpressionIrV2;
      sourceRef?: SourceRefV2;
    }
  | {kind: 'json-scalar-text'; valueType: 'string'; value: ExpressionIrV2; sourceRef?: SourceRefV2}
  | {kind: 'yaml-stringify'; valueType: 'string'; value: ExpressionIrV2; sourceRef?: SourceRefV2}
  /** `{id, version}` of the schema a named value is bound to, or an empty object. */
  | {kind: 'named-value-schema'; valueType: 'json-object'; name: ExpressionIrV2; sourceRef?: SourceRefV2}
  | ({kind: 'schema-exists'; valueType: 'boolean'; sourceRef?: SourceRefV2} & SchemaReferenceV2)
  /** One reporter block. Skipped after a failure, it is false for a boolean and empty text otherwise. */
  | {
      kind: 'structured-attempt';
      valueType: StructuredAttemptTypeV2;
      value: ExpressionIrV2;
      onFailure: StructuredFailureModeV2;
      sourceRef?: SourceRefV2;
    };

/** A number becomes a union, because the skipped block reports empty text. */
type StructuredAttemptNumberV2 = {kind: 'union'; members: ['number', 'string']};
export const STRUCTURED_ATTEMPT_NUMBER_V2: StructuredAttemptNumberV2 = {kind: 'union', members: ['number', 'string']};
export type StructuredAttemptTypeV2 = 'boolean' | 'string' | 'json-text' | StructuredAttemptNumberV2;

export type StatementIrV2 =
  | {kind: 'set-status'; status: number; sourceRef?: SourceRefV2}
  | {kind: 'set-header'; name: string; value: ExpressionIrV2; sourceRef?: SourceRefV2}
  | {kind: 'remove-header'; name: string; sourceRef?: SourceRefV2}
  | {
      kind: 'set-handler-variable' | 'change-handler-variable';
      name: ExpressionIrV2;
      value: ExpressionIrV2;
      sourceRef?: SourceRefV2;
    }
  | {kind: 'delete-handler-variable'; name: ExpressionIrV2; sourceRef?: SourceRefV2}
  | {kind: 'clear-handler-variables'; sourceRef?: SourceRefV2}
  | {
      kind: 'kvs-set-text';
      namespace: ExpressionIrV2;
      key: ExpressionIrV2;
      value: ExpressionIrV2;
      sourceRef?: SourceRefV2;
    }
  | {
      kind: 'kvs-delete';
      namespace: ExpressionIrV2;
      key: ExpressionIrV2;
      sourceRef?: SourceRefV2;
    }
  | {
      kind: 'record-create';
      collection: string;
      data: ExpressionIrV2;
      result: BindingDeclarationV2;
      sourceRef?: SourceRefV2;
    }
  | {
      kind: 'record-list';
      collection: string;
      result: BindingDeclarationV2;
      sourceRef?: SourceRefV2;
    }
  | {
      kind: 'record-get' | 'record-delete';
      id: ExpressionIrV2;
      result: BindingDeclarationV2;
      sourceRef?: SourceRefV2;
    }
  | {
      kind: 'asset-resolve';
      locator: BinaryLocatorV2;
      result: BindingDeclarationV2;
      sourceRef?: SourceRefV2;
    }
  | {
      kind: 'request-body-binary';
      maxBytes: number;
      result: BindingDeclarationV2;
      sourceRef?: SourceRefV2;
    }
  | {
      kind: 'asset-object-get';
      ref: ExpressionIrV2;
      maxBytes: number;
      result: BindingDeclarationV2;
      sourceRef?: SourceRefV2;
    }
  | {
      kind: 'asset-object-put';
      locator: BinaryLocatorV2;
      body: string;
      metadata: BinaryMetadataV2;
      maxBytes: number;
      result: BindingDeclarationV2;
      sourceRef?: SourceRefV2;
    }
  | {
      kind: 'asset-object-delete';
      target: BinaryDeleteTargetV2;
      result: BindingDeclarationV2;
      sourceRef?: SourceRefV2;
    }
  | {
      kind: 'if';
      condition: ExpressionIrV2;
      then: StatementIrV2[];
      else?: StatementIrV2[];
      sourceRef?: SourceRefV2;
    }
  | {
      kind: 'bounded-loop';
      maxIterations: number;
      body: StatementIrV2[];
      sourceRef?: SourceRefV2;
    }
  | {
      kind: 'json-for-each';
      loopId: string;
      root: ExpressionIrV2;
      path: PathSegmentV2[];
      maxIterations: number;
      body: StatementIrV2[];
      onFailure?: StructuredFailureModeV2;
      sourceRef?: SourceRefV2;
    }
  | {
      kind: 'named-value-set';
      name: ExpressionIrV2;
      value: ExpressionIrV2;
      schema: NamedValueSchemaPolicyV2;
      onFailure?: StructuredFailureModeV2;
      sourceRef?: SourceRefV2;
    }
  | {kind: 'named-value-delete'; name: ExpressionIrV2; onFailure?: StructuredFailureModeV2; sourceRef?: SourceRefV2}
  | ({
      kind: 'schema-define';
      /** JSON text of the schema document. */
      text: ExpressionIrV2;
      onFailure?: StructuredFailureModeV2;
      sourceRef?: SourceRefV2;
    } & SchemaReferenceV2)
  /** Starts assembling a schema, in place of any other that was begun. */
  | ({
      kind: 'schema-begin';
      /** `allow` or `reject`. */
      extra: ExpressionIrV2;
      onFailure?: StructuredFailureModeV2;
      sourceRef?: SourceRefV2;
    } & SchemaReferenceV2)
  | {
      kind: 'schema-property';
      property: ExpressionIrV2;
      type: ExpressionIrV2;
      /** `required` or `optional`. */
      required: ExpressionIrV2;
      onFailure?: StructuredFailureModeV2;
      sourceRef?: SourceRefV2;
    }
  | {kind: 'schema-commit'; onFailure?: StructuredFailureModeV2; sourceRef?: SourceRefV2}
  | ({kind: 'schema-delete'; onFailure?: StructuredFailureModeV2; sourceRef?: SourceRefV2} & SchemaReferenceV2)
  | {
      kind: 'respond-binary';
      body: string;
      disposition?: BinaryContentDispositionV2;
      sourceRef?: SourceRefV2;
    }
  | {
      kind: 'respond-named-body';
      reference: NamedDataReferenceV2;
      representation: NamedBodyRepresentationV2;
      targetId?: string;
      maxBytes: number;
      sourceRef?: SourceRefV2;
    }
  | {
      kind: 'respond';
      format: 'text' | 'html' | 'json';
      body: ExpressionIrV2;
      sourceRef?: SourceRefV2;
    };

export type CapabilityRequirementV2 =
  | {kind: 'record-store'}
  | {kind: 'key-value-store'}
  | {kind: 'object-storage'}
  | {kind: 'streaming-body'}
  | {kind: 'named-body-provider'}
  | {kind: 'request-metadata'; field: 'client-address'}
  | {kind: 'auth'; scheme: 'external-jwt' | 'trusted-access-jwt'};

export type AuthPolicyV2 =
  | {kind: 'none'}
  | {kind: 'jwt'; scheme: 'external-jwt' | 'trusted-access-jwt'};

export type HttpMethodV2 = 'ALL' | 'GET' | 'HEAD' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'OPTIONS';

export interface RouteIrV2 {
  id: string;
  method: HttpMethodV2;
  path: string;
  auth: 'public' | 'required';
  body: StatementIrV2[];
  sourceRef?: SourceRefV2;
}

export interface DeployIrV2 {
  version: typeof DEPLOY_IR_V2_VERSION;
  name: string;
  auth: AuthPolicyV2;
  capabilities: CapabilityRequirementV2[];
  routes: RouteIrV2[];
}

export interface CompilerDiagnosticV2 {
  severity: 'warning' | 'error';
  code: `TW2_${string}`;
  message: string;
  sourceRef?: SourceRefV2;
}
