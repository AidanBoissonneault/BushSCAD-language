import { describe, expect, it } from 'vitest';
import { parseOk } from '../fixtures/parse.js';

describe('ellipse path primitives', () => {
  it('parses exact placed ellipses among explicit path geometry', () => {
    const ast = parseOk(
      `sketch seal = path(
        ellipse(40, 20) at (5, -2),
        construction axis = line((-20, 0), (20, 0))
      );`,
    );
    expect(ast.statements[0]).toMatchObject({
      kind: 'sketch',
      primitive: {
        kind: 'pathSketch',
        items: [
          {
            kind: 'primitive',
            primitive: {
              kind: 'sketchAt',
              primitive: { kind: 'ellipse' },
            },
          },
          { kind: 'segment' },
        ],
      },
    });
  });

  it('parses construction ellipses as compact path members', () => {
    const ast = parseOk(
      'sketch ellipse_guide = path(construction ellipse(40, 20));',
    );

    expect(ast.statements[0]).toMatchObject({
      primitive: {
        items: [
          {
            kind: 'primitive',
            construction: true,
            primitive: { kind: 'ellipse' },
          },
        ],
      },
    });
  });
});
