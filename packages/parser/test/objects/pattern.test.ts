import { describe, expect, it } from 'vitest';
import { parse } from '../../src/core/parser.js';
import { parseOk } from '../fixtures/parse.js';

describe('pattern argument order', () => {
  it.each([
    ['count:3,radial', 3],
    ['count:3,radial,count:7', 7],
  ] as const)(
    'uses a pre-mode count only as a fallback in %s',
    (args, value) => {
      expect(
        parseOk(`pattern(hole,${args},axis:b.top);`).statements[0],
      ).toMatchObject({ kind: 'patternRadial', count: { value } });
    },
  );
  it('allows positional tuple spacing when only Y has been filled', () => {
    expect(
      parseOk('pattern(hole,spacing_y:3,4,(2,5));').statements[0],
    ).toMatchObject({
      kind: 'patternLinear',
      spacingX: { value: 2 },
      spacingY: { value: 5 },
    });
  });
  it('reports duplicate aliases by canonical name and preserves scalar spacing', () => {
    const result = parse(
      'pattern(hole,linear,count_x:4,x:7,spacing:3,spacing_y:4);',
      'test.bscd',
    );
    expect(result.errors.map((e) => e.message)).toEqual([
      "pattern() got duplicate argument 'countX'",
      "pattern() got duplicate argument 'spacingY'",
    ]);
    expect(result.ast.statements[0]).toMatchObject({
      countX: { value: 4 },
      spacingX: { value: 3 },
      spacingY: null,
    });
  });
});
