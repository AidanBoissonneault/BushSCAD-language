import { describe, expect, it } from 'vitest';
import { resolveErrors, resolveOk } from './test-support.js';

describe('M18 anchors and rotate', () => {
  it('reports the outer command before checking angle and axis references', () => {
    const errors = resolveErrors(`
rotate missing turn around shaft.top.center;
part p {
    transform(missing, rotate(turn, shaft.top.center));
    pattern(missing, radial, copies, shaft.top.center);
}
`);
    expect(errors).toEqual([
      "Undefined object 'missing' in rotate",
      "Undefined variable 'turn'",
      "Undefined reference 'shaft'",
      "Undefined object 'missing' in transform",
      "Undefined variable 'turn'",
      "Undefined reference 'shaft'",
      "Undefined object 'missing' in pattern",
      "Undefined variable 'copies'",
      "Undefined reference 'shaft'",
    ]);
  });

  it('resolves indexed pattern instances through their base object', () => {
    resolveOk(`
obj peg = cube(2);
pattern(peg, linear, 3, 4);
part p { transform(peg[1], translate(x: 2)); }
`);
  });

  it('allows anchors in downstream operations and function arguments', () => {
    resolveOk(`
fn drill(target) {
    sketch h = circle(3);
    return {
        obj h = cut(h, 1 , @target.center),
    }
}
part p {
    sketch profile = rect(20, 10);
    obj base = extrude(profile, 4) {
        @top_face = @base.top;
    }
    place(drill(top_face), @top_face.center);
    rotate base 45deg around top_face.center;
}
`);
  });

  it('reports undefined rotate targets', () => {
    const errors = resolveErrors(`
part p {
    rotate missing 45deg around z;
}
`);
    expect(errors.some((e) => e.includes("Undefined object 'missing'"))).toBe(
      true,
    );
  });
});
