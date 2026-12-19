import type { WrapMode } from '../ast/sketchPrimitives.js';
import type { IRProfileSegment } from '../sketch/sketchIr.js';
import type { WrapPoint } from './wrapTypes.js';
import { GEOM_EPS, pointDistance, signedArea } from './wrapTypes.js';

const FLEX_RATIO = 0.12;
const FLEX_STEPS = 8;

type WrapLineFlexMode = Extract<WrapMode, 'convex' | 'concave'>;

export type WrapLineFlexContext = {
  mode: WrapLineFlexMode;
  orientation: number;
};

/** Keep closure and edge names consistent when rounding falls back to straight spans. */
export function closedWrapLineSegments(
  points: WrapPoint[],
  mode: WrapMode = 'ordered',
): IRProfileSegment[] {
  const flex = wrapLineFlexContext(points, mode);
  return points.flatMap((from, index) =>
    generatedWrapLineSegments(
      from,
      points[(index + 1) % points.length],
      flex ? `${mode}_edge_${index + 1}` : `edge_${index + 1}`,
      flex,
    ),
  );
}

/** Winding determines the interior even when authored points run clockwise. */
export function wrapLineFlexContext(
  points: WrapPoint[],
  mode: WrapMode,
): WrapLineFlexContext | null {
  if (mode !== 'concave' && mode !== 'convex') return null;
  if (points.length < 3) return null;
  return { mode, orientation: signedArea(points) >= 0 ? 1 : -1 };
}

/** Only generated edges may bow. Authored profile lines must keep their endpoints and shape. */
export function generatedWrapLineSegments(
  from: WrapPoint,
  to: WrapPoint,
  name: string,
  flex: WrapLineFlexContext | null,
): IRProfileSegment[] {
  const length = pointDistance(from, to);
  if (length <= GEOM_EPS) return [];
  if (!flex) return [{ kind: 'line', name, from, to }];
  const normal = flexNormal(from, to, flex, length);
  const midpoint: WrapPoint = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
  const control: WrapPoint = [
    midpoint[0] + normal[0] * length * FLEX_RATIO,
    midpoint[1] + normal[1] * length * FLEX_RATIO,
  ];

  const segments: IRProfileSegment[] = [];
  let previous = quadraticPoint(from, control, to, 0);
  for (let step = 1; step <= FLEX_STEPS; step++) {
    const point = quadraticPoint(from, control, to, step / FLEX_STEPS);
    segments.push({
      kind: 'line',
      name: name + '_' + step,
      from: previous,
      to: point,
    });
    previous = point;
  }
  return segments;
}

function flexNormal(
  from: WrapPoint,
  to: WrapPoint,
  flex: WrapLineFlexContext,
  length: number,
): WrapPoint {
  const interiorSign =
    flex.mode === 'concave' ? flex.orientation : -flex.orientation;
  return [
    (-(to[1] - from[1]) / length) * interiorSign,
    ((to[0] - from[0]) / length) * interiorSign,
  ];
}

function quadraticPoint(
  start: WrapPoint,
  control: WrapPoint,
  end: WrapPoint,
  t: number,
): WrapPoint {
  const inverse = 1 - t;
  return [
    inverse ** 2 * start[0] + 2 * inverse * t * control[0] + t ** 2 * end[0],
    inverse ** 2 * start[1] + 2 * inverse * t * control[1] + t ** 2 * end[1],
  ];
}
