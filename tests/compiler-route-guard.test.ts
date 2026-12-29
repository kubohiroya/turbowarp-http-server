import {describe, expect, it} from 'vitest';
import {compileTurboWarpProjectV2} from '../src/compiler/index.js';
import {HTTP} from './structured-data-support.js';

type Blocks = Record<string, Record<string, unknown>>;

const method = (value: string, id: string): Blocks => equals(id, 'currentHttpMethod', value);
const path = (value: string, id: string): Blocks => equals(id, 'currentRequestPath', value);

function equals(id: string, reporter: string, value: string): Blocks {
  return {
    [id]: {opcode: 'operator_equals', next: null, parent: 'guard', inputs: {OPERAND1: [3, `${id}-r`, [10, '']], OPERAND2: [1, [10, value]]}},
    [`${id}-r`]: {opcode: `${HTTP}${reporter}`, next: null, parent: id, inputs: {}}
  };
}

function and(left: string, right: string): Blocks {
  return {and: {opcode: 'operator_and', next: null, parent: 'guard', inputs: {OPERAND1: [2, left], OPERAND2: [2, right]}}};
}

function compile(handlers: ReadonlyArray<{condition: string; blocks: Blocks}>): ReturnType<typeof compileTurboWarpProjectV2> {
  const all: Blocks = {};
  handlers.forEach(({condition, blocks}, index) => {
    const local: Blocks = {
      hat: {opcode: `${HTTP}whenHttpRequestReceived`, next: 'guard', parent: null, topLevel: true, inputs: {}},
      guard: {opcode: 'control_if', next: null, parent: 'hat', inputs: {CONDITION: [2, condition], SUBSTACK: [2, 'respond']}},
      respond: {opcode: `${HTTP}respondWithText`, next: null, parent: 'guard', inputs: {BODY: [1, [10, 'ok']]}},
      ...blocks
    };
    // Block IDs are unique within a sprite.
    Object.assign(all, JSON.parse(JSON.stringify(local, (key, value: unknown) => {
      if (typeof value === 'string' && value in local && key !== 'opcode') return `${index}:${value}`;
      if (value === local) return Object.fromEntries(Object.entries(local).map(([id, block]) => [`${index}:${id}`, block]));
      return value;
    })));
  });
  return compileTurboWarpProjectV2({targets: [{isStage: false, name: 'board', blocks: all}]});
}

describe('route guard', () => {
  it('serves several paths from one sprite, whichever comparison comes first', () => {
    const {ir, diagnostics, warnings} = compile([
      {condition: 'and', blocks: {...and('m', 'p'), ...method('GET', 'm'), ...path('/', 'p')}},
      {condition: 'and', blocks: {...and('p', 'm'), ...method('get', 'm'), ...path('/api/works', 'p')}},
      {condition: 'and', blocks: {...and('m', 'p'), ...method('POST', 'm'), ...path('/api/works', 'p')}}
    ]);
    expect(diagnostics).toEqual([]);
    expect(ir.routes.map((route) => `${route.method} ${route.path}`)).toEqual(['GET /', 'GET /api/works', 'POST /api/works']);
    expect(warnings).toEqual([]);
  });

  it('keeps the name of the sprite as the path when only the method is compared', () => {
    const {ir, diagnostics, warnings} = compile([{condition: 'm', blocks: method('GET', 'm')}]);
    expect(diagnostics).toEqual([]);
    expect(ir.routes[0]).toMatchObject({method: 'GET', path: '/board'});
    expect(warnings.map(({code}) => code)).toEqual(['TW2_ROUTE_FROM_NAME']);
  });

  it.each(['works', '/Works', '/works/', '/works/:id', '/*', '/a//b', '/..', '/作品', ''])('stops at the path %j', (value) => {
    const {diagnostics} = compile([{condition: 'and', blocks: {...and('m', 'p'), ...method('GET', 'm'), ...path(value, 'p')}}]);
    expect(diagnostics.map(({code}) => code)).toContain('TW2_CONTROL_FLOW_UNSUPPORTED');
  });

  it('stops at a condition with no method or two methods', () => {
    for (const blocks of [
      {...and('a', 'b'), ...path('/a', 'a'), ...path('/b', 'b')},
      {...and('a', 'b'), ...method('GET', 'a'), ...method('POST', 'b')}
    ]) {
      expect(compile([{condition: 'and', blocks}]).diagnostics.map(({code}) => code)).toContain('TW2_CONTROL_FLOW_UNSUPPORTED');
    }
  });

  it('reports the same method and path twice', () => {
    const blocks = {...and('m', 'p'), ...method('GET', 'm'), ...path('/a', 'p')};
    const {diagnostics} = compile([{condition: 'and', blocks}, {condition: 'and', blocks}]);
    expect(diagnostics.map(({code}) => code)).toEqual(['TW2_DUPLICATE_ROUTE']);
  });
});
