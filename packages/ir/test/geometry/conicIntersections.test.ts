import { describe, expect, it } from 'vitest';
import { ellipse, line } from '../fixtures/conicSegments.js';
import { intersectEllipseSegment } from '../../src/index.js';

describe('exact ellipse intersections', () => {
  it.each([true, false])(
    'clips circle crossings to the requested semicircle (clockwise %s)',
    (clockwise) => {
      const { intersections } = intersectEllipseSegment(ellipse([0, 0], 6, 4), {
        kind: 'arc',
        name: 'half',
        from: [5, 0],
        to: [-5, 0],
        radius: 5,
        clockwise,
      });
      expect(intersections).toHaveLength(2);
      for (const { point, secondParameter } of intersections) {
        expect(Math.sign(point[1])).toBe(clockwise ? -1 : 1);
        expect(secondParameter).toBeGreaterThan(0);
        expect(secondParameter).toBeLessThan(1);
      }
    },
  );
  it('finds line secants, tangencies, and misses', () => {
    const curve = ellipse([0, 0], 10, 5);
    expect(
      intersectEllipseSegment(curve, line([-20, 0], [20, 0])).intersections,
    ).toHaveLength(2);
    const tangent = intersectEllipseSegment(curve, line([-20, 5], [20, 5]));
    expect(tangent.intersections).toHaveLength(1);
    expect(tangent.intersections[0].tangent).toBe(true);
    expect(
      intersectEllipseSegment(curve, line([-20, 6], [20, 6])).intersections,
    ).toEqual([]);
  });

  it('finds four ellipse crossings and preserves tangencies', () => {
    const horizontal = ellipse([0, 0], 10, 6);
    const vertical = ellipse([0, 0], 6, 10);
    expect(
      intersectEllipseSegment(horizontal, vertical).intersections,
    ).toHaveLength(4);
    const tangent = intersectEllipseSegment(
      ellipse([0, 0], 10, 5),
      ellipse([20, 0], 10, 5),
    );
    expect(tangent.intersections).toHaveLength(1);
    expect(tangent.intersections[0].tangent).toBe(true);
  });

  it('classifies coincident ellipses without arbitrary points', () => {
    expect(
      intersectEllipseSegment(ellipse([2, -4], 12, 3), ellipse([2, -4], 12, 3)),
    ).toEqual({ relation: 'coincident', intersections: [] });
  });
});
