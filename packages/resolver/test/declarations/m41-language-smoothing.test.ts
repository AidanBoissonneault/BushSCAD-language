import { describe, expect, it } from 'vitest';
import { resolveErrors } from '../core/test-support.js';

describe('M41 language expectation smoothing resolver', () => {
  it('checks declared and inline coordinates in the same order', () => {
    const points = 'polyline([(a,b,c),(d,e,f)])';
    const errors = ['a', 'b', 'c', 'd', 'e', 'f'].map(
      (name) => `Undefined variable '${name}'`,
    );
    expect(resolveErrors(`path rail = ${points};`)).toEqual(errors);
    expect(
      resolveErrors(`obj rod = sweep(circle(2) along ${points});`),
    ).toEqual(errors);
  });

  it('resolves expressions inside inline sketch and path operands', () => {
    const errors = resolveErrors(`
part p {
  obj base = extrude(rect(missing_width, 40), 10);
  obj swept = sweep(circle(3) along polyline([(0, missing_y, 0), (0, 0, 10)]));
}`);
    expect(errors).toEqual(
      expect.arrayContaining([
        "Undefined variable 'missing_width'",
        "Undefined variable 'missing_y'",
      ]),
    );
  });
});
