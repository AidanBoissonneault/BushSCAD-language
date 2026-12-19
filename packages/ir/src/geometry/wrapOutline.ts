import type { WrapMode } from '../ast/sketchPrimitives.js';
import type { WrapPoint } from './wrapTypes.js';

/** Only convex wraps may discard authored order and interior points. */
export function wrapOutlinePoints(
  points: WrapPoint[],
  mode: WrapMode,
): WrapPoint[] {
  if (mode === 'convex') return convexHull(points);
  return points;
}

function convexHull(points: WrapPoint[]): WrapPoint[] {
  if (points.length <= 3) return points;
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const lower: WrapPoint[] = [];
  for (const point of sorted) pushHullPoint(lower, point);
  const upper: WrapPoint[] = [];
  for (let i = sorted.length - 1; i >= 0; i--) pushHullPoint(upper, sorted[i]);
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

function pushHullPoint(hull: WrapPoint[], point: WrapPoint): void {
  while (
    hull.length >= 2 &&
    cross(hull[hull.length - 2], hull[hull.length - 1], point) <= 0
  ) {
    hull.pop();
  }
  hull.push(point);
}

function cross(a: WrapPoint, b: WrapPoint, c: WrapPoint): number {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}
