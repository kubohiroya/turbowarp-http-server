import {readFile} from 'node:fs/promises';
import {describe, expect, it} from 'vitest';
import {HTML_BUILDER_SOURCE, SCRATCH_OPERATORS_SOURCE} from '../src/compiler/pipeline/runtime-sources.js';

describe('the code shared with the generated server', () => {
  it.each([
    ['src/html-builder.ts', HTML_BUILDER_SOURCE],
    ['src/scratch-operators.ts', SCRATCH_OPERATORS_SOURCE]
  ])('embeds the current %s (run `pnpm run runtime-sources` after a change)', async (file, embedded) => {
    const source = (await readFile(file, 'utf8')).replaceAll('\r\n', '\n');
    expect(embedded).toBe(source);
    // It becomes part of one generated module.
    expect(source).not.toMatch(/^import /mu);
  });
});
