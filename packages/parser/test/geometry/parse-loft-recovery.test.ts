import { describe, expect, it } from 'vitest';
import { parse } from '../../src/core/parser.js';
import { part } from '../fixtures/part-selectors.js';

describe('loft parser recovery', () => {
  it('recovers an incomplete loft before the next top-level statement', () => {
    const result = parse(
      'obj objname = loft(\nsketch a = rect(1, 1);',
      'test.bscd',
    );

    expect(result.errors.some((e) => e.message.includes('Unclosed loft'))).toBe(
      true,
    );
    expect(result.ast.statements.some((s) => s.kind === 'sketch')).toBe(true);
  });

  it('recovers an incomplete loft before the next part-body statement', () => {
    const result = parse(
      'part p {\n  obj objname = loft(\n  sketch a = rect(1, 1);\n}',
      'test.bscd',
    );

    expect(result.errors.some((e) => e.message.includes('Unclosed loft'))).toBe(
      true,
    );
    expect(
      part(result.ast, 'p').body.statements.some((s) => s.kind === 'sketch'),
    ).toBe(true);
  });

  it('keeps valid loft syntax unchanged', () => {
    const result = parse(
      'obj body = loft(profile, mid, height: 40, guide: rail);',
      'test.bscd',
    );

    expect(result.errors).toHaveLength(0);
    expect(result.ast.statements[0]).toMatchObject({
      kind: 'obj',
      operation: {
        kind: 'loft',
        sketches: [
          { kind: 'namedSketch', name: 'profile' },
          { kind: 'namedSketch', name: 'mid' },
        ],
        guide: { kind: 'namedSketch', name: 'rail' },
      },
    });
  });
});

it('recovers the next statement when a number occupies a profile slot', () => {
  const result = parse(
    'obj r = loft(a,b,2,height:3); var tail=4;',
    'test.bscd',
  );
  expect(result.errors.map((e) => e.message)).toContain(
    'Expected loft profile',
  );
  expect(result.ast.statements).toMatchObject([{ kind: 'var', name: 'tail' }]);
});
it('distinguishes nested height labels from a later loft height', () => {
  const result = parse(
    'obj r = loft(a,b,c,rect(1,height:2),d,height:8); obj s = loft(a,b,fn1(height:3));',
    'test.bscd',
  );
  expect(result.errors).toEqual([]);
  expect(result.ast.statements).toMatchObject([
    {
      operation: {
        sketches: [
          {},
          {},
          { name: 'c' },
          { kind: 'inlineSketch' },
          { name: 'd' },
        ],
        height: { value: 8 },
      },
    },
    { operation: { sketches: [{}, {}], height: { kind: 'call' } } },
  ]);
});
