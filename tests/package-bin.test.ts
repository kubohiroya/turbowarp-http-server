import {readFile} from 'node:fs/promises';
import {describe, expect, it} from 'vitest';

const {bin} = JSON.parse(await readFile('package.json', 'utf8')) as {bin: Record<string, string>};

describe('commands of the package', () => {
  // Without it, the shell that npx starts reads the JavaScript as a shell script.
  it.each(Object.entries(bin))('%s runs with Node.js', async (_name, path) => {
    expect(await readFile(path, 'utf8')).toMatch(/^#!\/usr\/bin\/env node\n/u);
  });
});
