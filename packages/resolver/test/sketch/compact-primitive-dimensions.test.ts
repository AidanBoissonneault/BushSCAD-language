import { parse } from '@bushscad/parser';
import { describe, expect, it } from 'vitest';
import { resolve } from '../../src/index.js';

/** Assignment checks need both the diagnostics and the expressions bound in the AST. */
function resolved(source: string) {
  const parsed = parse(source, 'compact-dimensions.bscd');
  expect(parsed.errors.map((error) => error.message)).toEqual([]);
  return resolve(parsed.ast, 'compact-dimensions.bscd', () => null);
}

describe('compact primitive dimension resolution', () => {
  it('checks nested dimensions before placement coordinates and modifier values', () => {
    const result = resolved(
      'sketch s = offset(rect(_,2) at (dx,dy), pad) + circle(2);',
    );
    expect(result.errors.map((error) => error.message)).toEqual([
      "Compact primitive '_' for 'width' requires a following @ dimension assignment",
      "Compact primitive '_' for 'width' requires a following @ dimension assignment",
      "Undefined variable '_'",
      "Undefined variable 'dx'",
      "Undefined variable 'dy'",
      "Undefined variable 'pad'",
    ]);
  });

  it('uses the distance across opposite sides, including reversed aliases', () => {
    const result = resolved(`
sketch panel = rect(_, _, right: far, left: near);
@(panel.far, panel.near) = 15;
@(panel.top, panel.bottom) = 9;
`);
    expect(result.errors).toEqual([]);
    expect(result.ast.statements[0]).toMatchObject({
      primitive: {
        width: { kind: 'number', value: 15 },
        height: { kind: 'number', value: 9 },
        compactDimensions: [{ parameter: 'width' }, { parameter: 'height' }],
      },
    });
  });

  it('checks offsets before reporting duplicates and keeps the first expression', () => {
    const result = resolved(`
sketch hole = circle(_);
@hole.diameter = firstSize at labelOffset;
@hole.diameter = discarded;
`);
    expect(result.errors.map((error) => error.message)).toEqual([
      "Undefined variable 'labelOffset'",
      "Compact primitive parameter 'diameter' has more than one dimension assignment",
      "Undefined variable 'firstSize'",
    ]);
  });

  it('binds rectangle and circle placeholders from owned assignments', () => {
    const result = resolved(`
var plate_width = 77.808;
sketch plate = rect(_, 44.384, left: datum) at (42.796, 22.192);
@plate.bottom = plate_width;
@(plate.datum, origin.y_axis) = 3;
sketch hole = circle(_);
@hole.diameter = 12;
`);

    expect(result.errors).toEqual([]);
    const [plate, hole] = result.ast.statements.filter(
      (item) => item.kind === 'sketch',
    );
    expect(plate).toMatchObject({
      primitive: {
        primitive: {
          width: { kind: 'identifier', name: 'plate_width' },
          compactDimensions: [{ parameter: 'width' }, {}],
        },
      },
    });
    expect(hole).toMatchObject({
      primitive: {
        diameter: { kind: 'number', value: 12 },
        compactDimensions: [{ parameter: 'diameter' }],
      },
    });
  });

  it('rejects an unbound placeholder and unknown side reference', () => {
    const parsed = parse(
      `
sketch plate = rect(_, 20);
@plate.missing = 10;
`,
      'compact-dimensions.bscd',
    );
    expect(parsed.errors.map((error) => error.message)).toContain(
      "No compact primitive owns dimension reference 'missing'",
    );
    const result = resolve(parsed.ast, 'compact-dimensions.bscd', () => null);
    expect(result.errors.map((error) => error.message)).toContain(
      "Compact primitive '_' for 'width' requires a following @ dimension assignment",
    );
  });
});
