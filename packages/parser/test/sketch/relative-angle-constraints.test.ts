import { describe, expect, it } from 'vitest';
import { parseOk } from '../fixtures/parse.js';

describe('relative angle syntax', () => {
  it('parses driving and reference angles while preserving absolute syntax', () => {
    const ast = parseOk(
      `
sketch angles = path(
  reference = line((0, 0), (20, 0)),
  driven = line((30, 0), (40, 10)),
  close(),
  constraint(driven, angle, reference, 45deg, at: (25, 8)),
  constraint(reference, angle, 0deg),
  dimension driven.angle to reference at (25, 12)
);`,
    );

    const sketch = ast.statements[0];
    expect(sketch.kind).toBe('sketch');
    if (sketch.kind !== 'sketch' || sketch.primitive.kind !== 'pathSketch')
      throw new Error('Expected a path sketch');
    expect(sketch.primitive.constraints).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          constraint: 'angle',
          target: 'driven',
          ref: 'reference',
        }),
        expect.objectContaining({ constraint: 'angle', target: 'reference' }),
      ]),
    );
    expect(sketch.primitive.dimensions[0]).toMatchObject({
      dimension: 'angle',
      target: 'driven',
      ref: 'reference',
    });
  });
});
