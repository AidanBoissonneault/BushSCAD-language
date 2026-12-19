import type { IREllipseSegment } from '../sketch/sketchIr.js';

export const ELLIPSE_TOLERANCE = 1e-7;
export const ELLIPSE_TAU = Math.PI * 2;

/** Use the exact curve parameter so trimming and preview sampling agree at endpoints. */
export function ellipsePoint(
  center: readonly [number, number],
  radiusX: number,
  radiusY: number,
  angle: number,
): [number, number] {
  return [
    center[0] + Math.cos(angle) * radiusX,
    center[1] + Math.sin(angle) * radiusY,
  ];
}

/** Coincident endpoints require an explicit full-turn flag to distinguish a loop from a zero sweep. */
export function ellipseSweep(segment: IREllipseSegment): number {
  if (segment.full) return segment.clockwise ? -ELLIPSE_TAU : ELLIPSE_TAU;
  let sweep = normalizeAngle(segment.endAngle - segment.startAngle);
  if (segment.clockwise && sweep !== 0) sweep -= ELLIPSE_TAU;
  return sweep;
}

/** Ray crossings omit the end parameter to avoid counting a shared join twice. */
export function ellipseSegmentParameter(
  segment: IREllipseSegment,
  angle: number,
  excludeEnd = false,
  tolerance = ELLIPSE_TOLERANCE,
): number | null {
  if (segment.full) {
    const offset = directedOffset(
      angle - segment.startAngle,
      segment.clockwise,
    );
    return Math.abs(offset) <= tolerance ? 0 : offset / ellipseSweep(segment);
  }
  const sweep = ellipseSweep(segment);
  const offset = directedOffset(angle - segment.startAngle, segment.clockwise);
  const parameter = offset / sweep;
  if (parameter < -tolerance || parameter > 1 + tolerance) return null;
  if (excludeEnd && parameter >= 1 - tolerance) return null;
  return parameter;
}

/** Sampling is only for preview and area estimates. Topology tests use the exact curve. */
export function sampleEllipseSegment(
  segment: IREllipseSegment,
  steps = 64,
): [number, number][] {
  const sweep = ellipseSweep(segment);
  const count = Math.max(0, Math.floor(steps + 1) || 0);
  const points = new Array<[number, number]>(count);
  for (let index = 0; index < count; index++) {
    points[index] = ellipsePoint(
      segment.center,
      segment.radiusX,
      segment.radiusY,
      segment.startAngle + sweep * (index / steps),
    );
  }
  return points;
}

/** A point on the underlying ellipse can lie outside its trimmed interval. */
export function pointOnEllipseSegment(
  point: readonly [number, number],
  segment: IREllipseSegment,
  tolerance = ELLIPSE_TOLERANCE,
): boolean {
  const nx = (point[0] - segment.center[0]) / segment.radiusX;
  const ny = (point[1] - segment.center[1]) / segment.radiusY;
  if (Math.abs(nx * nx + ny * ny - 1) > tolerance * 4) return false;
  return (
    ellipseSegmentParameter(segment, Math.atan2(ny, nx), false, tolerance) !==
    null
  );
}

/** A tangent touches the boundary without changing containment parity. */
export function ellipseRayCrossings(
  point: readonly [number, number],
  segment: IREllipseSegment,
): number {
  const relativeY = (point[1] - segment.center[1]) / segment.radiusY;
  if (Math.abs(relativeY) >= 1) return 0;
  const angle = Math.asin(relativeY);
  return [angle, Math.PI - angle].reduce((count, candidate) => {
    const x = segment.center[0] + Math.cos(candidate) * segment.radiusX;
    return x > point[0] &&
      ellipseSegmentParameter(segment, candidate, true) !== null
      ? count + 1
      : count;
  }, 0);
}

function directedOffset(angle: number, clockwise: boolean): number {
  const normalized = normalizeAngle(angle);
  return clockwise && normalized !== 0 ? normalized - ELLIPSE_TAU : normalized;
}

function normalizeAngle(angle: number): number {
  let normalized = ((angle % ELLIPSE_TAU) + ELLIPSE_TAU) % ELLIPSE_TAU;
  if (
    normalized <= ELLIPSE_TOLERANCE ||
    ELLIPSE_TAU - normalized <= ELLIPSE_TOLERANCE
  ) {
    normalized = 0;
  }
  return normalized;
}
