import {extensionConfig} from '../config.js';
import type {HttpMethodV2} from './ir-v2/types.js';

const METHOD_REPORTER = `${extensionConfig.id}_currentHttpMethod`;
const PATH_REPORTER = `${extensionConfig.id}_currentRequestPath`;
const METHODS: ReadonlySet<string> = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']);
/**
 * Lower case only: `=` ignores case in Scratch and a route does not, so another spelling would
 * be served in the browser and not on the server.
 */
const LITERAL_PATH = /^\/(?:[a-z0-9_-][a-z0-9._~-]*(?:\/[a-z0-9_-][a-z0-9._~-]*)*)?$/u;

interface GuardBlock {
  opcode?: unknown;
  inputs?: unknown;
}

export interface RouteGuard {
  method: HttpMethodV2;
  /** Absent when the guard compares the method only: the name of the sprite is the path then. */
  path?: string;
  /** Every block of the condition. */
  blockIds: string[];
}

/** Reads `method = GET` or `<method = GET> and <path = /works>`, with either operand first. */
export function readRouteGuard(blocks: Readonly<Record<string, GuardBlock>>, conditionId: string): RouteGuard | null {
  const condition = blocks[conditionId];
  if (condition?.opcode !== 'operator_and') {
    const method = readMethod(blocks, conditionId);
    return method === null ? null : {method: method.value as HttpMethodV2, blockIds: method.blockIds};
  }
  const [left, right] = operands(condition).map(blockReference);
  if (!left || !right) return null;
  for (const [methodId, pathId] of [[left, right], [right, left]] as const) {
    const method = readMethod(blocks, methodId);
    const path = readEquals(blocks, pathId, PATH_REPORTER);
    if (method === null || path === null || !LITERAL_PATH.test(path.value)) continue;
    return {
      method: method.value as HttpMethodV2,
      path: path.value,
      blockIds: [conditionId, ...method.blockIds, ...path.blockIds]
    };
  }
  return null;
}

/** Whether a condition reads the method or the path, and so looks like it is meant to choose a route. */
export function comparesRoute(blocks: Readonly<Record<string, GuardBlock>>, id: string | null): boolean {
  const block = id === null ? undefined : blocks[id];
  if (block === undefined) return false;
  if (block.opcode === METHOD_REPORTER || block.opcode === PATH_REPORTER) return true;
  const inputs = typeof block.inputs === 'object' && block.inputs !== null ? Object.values(block.inputs) : [];
  return inputs.some((input) => comparesRoute(blocks, blockReference(input)));
}

function readMethod(blocks: Readonly<Record<string, GuardBlock>>, id: string): {value: string; blockIds: string[]} | null {
  const method = readEquals(blocks, id, METHOD_REPORTER);
  if (method === null) return null;
  const value = method.value.toUpperCase();
  return METHODS.has(value) ? {...method, value} : null;
}

function readEquals(
  blocks: Readonly<Record<string, GuardBlock>>,
  id: string,
  reporterOpcode: string
): {value: string; blockIds: string[]} | null {
  const equals = blocks[id];
  if (equals?.opcode !== 'operator_equals') return null;
  const [left, right] = operands(equals);
  for (const [reporterInput, literalInput] of [[left, right], [right, left]]) {
    const reporterId = blockReference(reporterInput);
    if (reporterId === null || blocks[reporterId]?.opcode !== reporterOpcode) continue;
    const literal: unknown = Array.isArray(literalInput) ? literalInput[1] : undefined;
    if (Array.isArray(literal)) return {value: String(literal[1] ?? ''), blockIds: [id, reporterId]};
  }
  return null;
}

function operands(block: GuardBlock): [unknown, unknown] {
  const inputs = (typeof block.inputs === 'object' && block.inputs !== null ? block.inputs : {}) as Record<string, unknown>;
  return [inputs.OPERAND1, inputs.OPERAND2];
}

function blockReference(input: unknown): string | null {
  return Array.isArray(input) && typeof input[1] === 'string' ? input[1] : null;
}
