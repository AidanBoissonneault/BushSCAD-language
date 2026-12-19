import type { WrapMode } from '../ast/sketchPrimitives.js';
import type { IRProfileSegment } from '../sketch/sketchIr.js';
import type { EvaluatedWrapOptions, WrapPoint } from './wrapTypes.js';
import { closedWrapLineSegments } from './wrapLineSegments.js';
import { roundedWrapSegments } from './wrapRoundedCorners.js';
import { pointDistance } from './wrapTypes.js';

const DEFAULT_SMOOTH_TENSION = 0.25;

/** Editor previews and evaluation must agree on generated edges, including an explicit zero radius. */
export function wrapProfileSegments(
  points: WrapPoint[],
  mode: WrapMode,
  options: EvaluatedWrapOptions,
): IRProfileSegment[] {
  if (mode === 'smooth')
    return roundedWrapSegments(
      points,
      options.rounded ?? autoSmoothRadius(points, options.tension),
      mode,
    );
  return options.rounded
    ? roundedWrapSegments(points, options.rounded, mode)
    : closedWrapLineSegments(points, mode);
}

/** The shortest span limits how far an automatic blend can trim its neighbors. */
function autoSmoothRadius(
  points: WrapPoint[],
  tension: number | undefined,
): number {
  const ratio = tension ?? DEFAULT_SMOOTH_TENSION;
  const shortest = points.reduce((min, point, index) => {
    const next = points[(index + 1) % points.length];
    return Math.min(min, pointDistance(point, next));
  }, Number.POSITIVE_INFINITY);
  return Number.isFinite(shortest) ? shortest * ratio : 0;
}
