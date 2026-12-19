import { describe, expect, it } from 'vitest';
import { resolveErrors } from '../core/test-support.js';

describe('named sketch dimension resolution', () => {
  it('reports a cycle at the first active name even in a long dependency chain', () => {
    const count = 8000;
    const constraints = Array.from(
      { length: count },
      (_, i) => `constraint(edge, length, d${(i + 1) % count}) as d${i}`,
    );
    expect(
      resolveErrors(
        `sketch p = path(edge=line((0,0),(1,0)), ${constraints.join(',')});`,
      ),
    ).toEqual(["Cyclic sketch dimension reference involving 'd0'"]);
  });

  it('follows long arithmetic expressions and reports each active name once', () => {
    const sum = Array(12000).fill('1').join(' + ');
    expect(
      resolveErrors(`
sketch p = path(
  edge = line((0,0),(1,0)),
  constraint(edge, length, ${sum} + a + a) as a
);
`),
    ).toEqual(["Cyclic sketch dimension reference involving 'a'"]);
  });

  it('follows positional values before named arguments and uses the last duplicate definition', () => {
    expect(
      resolveErrors(`
sketch p = path(
  edge = line((0,0),(1,0)),
  constraint(edge, length, max(d, b, t: c)) as a,
  constraint(edge, length, a) as b,
  constraint(edge, length, c) as c,
  constraint(edge, length, d) as d,
  constraint(edge, length, b) as b
);
`),
    ).toEqual([
      "Duplicate sketch dimension name 'b'",
      "Cyclic sketch dimension reference involving 'd'",
      "Cyclic sketch dimension reference involving 'b'",
      "Cyclic sketch dimension reference involving 'c'",
    ]);
  });

  it('keeps local measurements out of label coordinates', () => {
    expect(
      resolveErrors(`
sketch p = path(
  a = line((0,0), (2,2)),
  constraint(a, length, widthLocal) as extra,
  dimension a.length at (widthLocal,1) as widthLocal
);
`),
    ).toEqual(["Undefined variable 'widthLocal'"]);
  });

  it('distinguishes axes, origin and endpoints before reporting point-pair roles', () => {
    expect(
      resolveErrors(`
sketch p = path(
  seg = line((0,0), (2,2)),
  constraint(seg.end, vertical, origin.x_axis),
  constraint(origin, midpoint, seg),
  constraint(ghost.start, horizontal, ghost.end)
);
`),
    ).toEqual([
      'Vertical point-pair reference must be a named point or segment endpoint',
      'Midpoint constraint target must be a named point or segment endpoint',
      "Constraint target 'ghost.start' not found in path",
      "Constraint reference 'ghost.end' not found in path",
      'Horizontal point-pair target must be a named point or segment endpoint',
      'Horizontal point-pair reference must be a named point or segment endpoint',
    ]);
  });

  it('allows order-independent local references', () => {
    expect(
      resolveErrors(`
sketch profile = path(
  base = line((0, 0), (20, 0)),
  side = line((20, 10)),
  constraint(side, length, base_length / 2) as side_length,
  dimension base.length at (10, -5) as base_length
);`),
    ).toEqual([]);
  });

  it('diagnoses duplicate names, visible binding collisions, and cycles', () => {
    const errors = resolveErrors(`
var width = 20;
sketch profile = path(
  a = line((0, 0), (10, 0)),
  b = line((0, 5), (10, 5)),
  constraint(a, length, b_length) as a_length,
  constraint(b, length, a_length) as b_length,
  dimension a.length at (5, -4) as duplicate,
  dimension b.length at (5, 9) as duplicate,
  dimension b.length at (5, 12) as width
);`);

    expect(errors).toEqual(
      expect.arrayContaining([
        "Duplicate sketch dimension name 'duplicate'",
        "Sketch dimension name 'width' conflicts with a visible binding",
        "Cyclic sketch dimension reference involving 'a_length'",
      ]),
    );
  });

  it('validates midpoint point and segment roles', () => {
    const errors = resolveErrors(`
sketch profile = path(
  base = line((0, 0), (20, 0)),
  side = line((20, 10)),
  constraint(base, midpoint, side.end)
);`);

    expect(errors).toEqual(
      expect.arrayContaining([
        'Midpoint constraint target must be a named point or segment endpoint',
        'Midpoint constraint reference must be a segment',
      ]),
    );
  });

  it('validates unary segment and binary point axis-alignment roles', () => {
    const errors = resolveErrors(`
sketch profile = path(
  base = line((0, 0), (20, 0)),
  side = line((20, 10)),
  constraint(base.start, horizontal),
  constraint(base, horizontal, side.end),
  constraint(base.start, vertical, side)
);`);

    expect(errors).toEqual(
      expect.arrayContaining([
        'Horizontal constraint target must be a segment when no reference is provided',
        'Horizontal point-pair target must be a named point or segment endpoint',
        'Vertical point-pair reference must be a named point or segment endpoint',
      ]),
    );
  });

  it('accepts point-pair axis alignment, including the sketch origin', () => {
    expect(
      resolveErrors(`
sketch profile = path(
  base = line((0, 0), (20, 0)),
  side = line((20, 10)),
  constraint(side.end, horizontal, base.start),
  constraint(base.start, vertical, origin)
);`),
    ).toEqual([]);
  });
});
