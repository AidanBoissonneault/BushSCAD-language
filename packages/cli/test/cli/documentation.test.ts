import { readFileSync } from 'node:fs';
import { compileSource } from '@bushscad/compiler';
import { describe, expect, it } from 'vitest';

const guide = readFileSync(new URL('../../README.md', import.meta.url), 'utf8');
const model = readFileSync(
  new URL('../../../../examples/docs/cli-plate.bscd', import.meta.url),
  'utf8',
);

describe('CLI getting started guide', () => {
  it('uses the published example as its first complete model', () => {
    const example = guide.match(/```bushscad\s*\n([\s\S]*?)\n```/)?.[1];
    expect(example?.replace(/\r\n?/g, '\n').trim()).toBe(
      model.replace(/\r\n?/g, '\n').trim(),
    );
  });

  it('compiles the model with the documented environment override', () => {
    const result = compileSource({
      source: model,
      filePath: '/plate.bscd',
      rootPath: '/',
      loadFile: () => null,
      env: { thickness: '6' },
    });
    expect(result.ok ? [] : result.errors).toEqual([]);
    if (!result.ok) return;
    expect(result.program.ops).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'extrude', depth: 6 }),
      ]),
    );
  });
});
