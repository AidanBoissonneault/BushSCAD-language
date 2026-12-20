import { describe, expect, it } from 'vitest';
import { evalErrors, evalOps } from '../../core/test-support.js';

describe('sketch expression evaluation', () => {
  it('reports each open operand after both children, including aliases and reused sketches', () => {
    const errors = evalErrors(`sketch open_a = path(line((0, 0), (1, 1)));
sketch mixed = (open_a + rect(2, 3)) as shell_a + (circle(4) - open_a);`);
    expect(errors.map((error) => error.span)).toEqual(
      [
        [17, 23],
        [64, 70],
        [17, 48],
        [52, 70],
      ].map(([col, endCol]) => ({
        file: 'test.bscd',
        line: 2,
        col,
        endLine: 2,
        endCol,
      })),
    );
    for (const error of errors) {
      expect(error.message).toBe(
        'Sketch boolean operands must be closed filled profiles',
      );
    }
  });

  it('evaluates failed siblings in order and skips closure checks on an incomplete operation', () => {
    const errors = evalErrors(`
sketch failed = fillet(circle(4), 1) + offset(ellipse(3, 5), 1);
sketch incomplete = offset(ellipse(3, 5), 1) + path(line((0, 0), (1, 1)));`);
    expect(errors.map((error) => error.message.split('(')[0])).toEqual([
      'fillet',
      'offset',
      'offset',
    ]);
  });

  it('preserves grouping and placement order around a corner-anchored primitive', () => {
    const [op] = evalOps(
      'sketch p = (rect(4, 6, origin: corner) as r - circle(2)) at (3, 4) as assembly + rect(2, 2);',
    );
    expect(op).toMatchObject({
      kind: 'sketch',
      primitive: {
        kind: 'sketchBoolean',
        op: 'add',
        left: {
          kind: 'sketchAlias',
          name: 'assembly',
          primitive: {
            kind: 'sketchAt',
            x: 3,
            y: 4,
            primitive: {
              kind: 'sketchBoolean',
              op: 'subtract',
              left: {
                kind: 'sketchAlias',
                name: 'r',
                primitive: {
                  kind: 'sketchAt',
                  x: 2,
                  y: -3,
                  primitive: { kind: 'rect', width: 4, height: 6 },
                },
              },
              right: { kind: 'circle', diameter: 2 },
            },
          },
        },
        right: { kind: 'rect', width: 2, height: 2 },
      },
    });
  });
});
