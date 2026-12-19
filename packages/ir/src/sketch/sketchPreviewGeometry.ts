import type {
  IRArcSegment,
  IREllipseSegment,
  IRPrimitive,
  IRProfileSegment,
} from '../shared/ir.js';
import type { SketchPreviewBounds } from './sketchPreview.js';
import { arcCenterCandidates } from '../geometry/geometry.js';
import { sampleEllipseSegment } from '../geometry/ellipseGeometry.js';

const ARC_SAMPLE_COUNT = 32;

/** Small nonzero dimensions must remain distinguishable from zero in the editor. */
export function compactSketchNumber(value: number): string {
  if (!Number.isFinite(value) || value === 0) return String(value);
  const rounded = Number(value.toFixed(3));
  if (rounded !== 0) return compactDecimal(rounded, 3);
  const leadingZeros = Math.max(
    0,
    -Math.floor(Math.log10(Math.abs(value))) - 1,
  );
  return compactDecimal(value, leadingZeros + 3);
}

function compactDecimal(value: number, decimals: number): string {
  return value.toFixed(decimals).replace(/\.?0+$/, '');
}

/** Empty previews still need a finite viewport origin. */
export function sketchBoundsFromPoints(
  points: [number, number][],
): SketchPreviewBounds {
  const bounds = initialBounds();
  for (const point of points) include(bounds, point);
  return finishBounds(bounds);
}

function initialBounds(): SketchPreviewBounds {
  return {
    minX: Infinity,
    maxX: -Infinity,
    minY: Infinity,
    maxY: -Infinity,
    width: 0,
    height: 0,
  };
}

function include(bounds: SketchPreviewBounds, point: [number, number]) {
  bounds.minX = Math.min(bounds.minX, point[0]);
  bounds.maxX = Math.max(bounds.maxX, point[0]);
  bounds.minY = Math.min(bounds.minY, point[1]);
  bounds.maxY = Math.max(bounds.maxY, point[1]);
}

function finishBounds(bounds: SketchPreviewBounds) {
  if (bounds.maxX < bounds.minX) return emptyBounds();
  bounds.width = bounds.maxX - bounds.minX;
  bounds.height = bounds.maxY - bounds.minY;
  return bounds;
}

/** Use the preview samples themselves so the viewport encloses the same polyline it displays. */
function profileBounds(segments: IRProfileSegment[]): SketchPreviewBounds {
  const bounds = initialBounds();
  for (const segment of segments) {
    if (segment.kind === 'line') {
      include(bounds, segment.from);
      include(bounds, segment.to);
      continue;
    }
    const points =
      segment.kind === 'arc'
        ? sketchArcPolyline(segment)
        : sketchEllipsePolyline(segment);
    for (const point of points) include(bounds, point);
  }
  return finishBounds(bounds);
}

function emptyBounds(): SketchPreviewBounds {
  return { minX: 0, maxX: 0, minY: 0, maxY: 0, width: 0, height: 0 };
}

function centeredBounds(width: number, height: number): SketchPreviewBounds {
  return {
    minX: -width / 2,
    maxX: width / 2,
    minY: -height / 2,
    maxY: height / 2,
    width,
    height,
  };
}

/** Keep the requested winding across the angle discontinuity at the negative X axis. */
function arcAngles(segment: IRArcSegment, center: [number, number]) {
  const { from, to, clockwise } = segment;
  const start = Math.atan2(from[1] - center[1], from[0] - center[0]);
  const end = Math.atan2(to[1] - center[1], to[0] - center[0]);
  let sweep = end - start;
  if (clockwise && sweep > 0) sweep -= Math.PI * 2;
  if (!clockwise && sweep < 0) sweep += Math.PI * 2;
  return { center, start, sweep };
}

/** A radius admits two centers. Prefer the shorter sweep and keep the first on a tie. */
export function sketchArcPolyline(
  segment: IRArcSegment,
  steps = ARC_SAMPLE_COUNT,
): [number, number][] {
  const centers = arcCenterCandidates(segment.from, segment.to, segment.radius);
  if (!centers) return [segment.from, segment.to];
  const first = arcAngles(segment, centers[0]);
  const second = arcAngles(segment, centers[1]);
  const { center, start, sweep } =
    Math.abs(second.sweep) < Math.abs(first.sweep) ? second : first;
  const points: [number, number][] = [];

  for (let i = 0; i <= steps; i++) {
    const angle = start + sweep * (i / steps);
    points.push([
      center[0] + Math.cos(angle) * segment.radius,
      center[1] + Math.sin(angle) * segment.radius,
    ]);
  }

  return points;
}

/** Keep screen sampling separate from the exact ellipse stored in IR. */
export function sketchEllipsePolyline(
  segment: IREllipseSegment,
  steps = 64,
): [number, number][] {
  return sampleEllipseSegment(segment, steps);
}

/** Independent line segments require both endpoints, including shared vertices. */
export function sketchSegmentsToLinePoints(
  points: [number, number][],
): number[] {
  const positions = new Array<number>(Math.max(0, points.length - 1) * 6);
  let offset = 0;
  for (let i = 1; i < points.length; i++) {
    const from = points[i - 1],
      to = points[i];
    positions[offset++] = from[0];
    positions[offset++] = from[1];
    positions[offset++] = 0;
    positions[offset++] = to[0];
    positions[offset++] = to[1];
    positions[offset++] = 0;
  }
  return positions;
}

/** Preview framing must retain local translations and include both operands during editing. */
export function sketchPreviewPrimitiveBounds(
  primitive: IRPrimitive,
): SketchPreviewBounds {
  switch (primitive.kind) {
    case 'rect':
    case 'roundrect':
    case 'ellipse':
      return centeredBounds(primitive.width, primitive.height);
    case 'circle':
      return centeredBounds(primitive.diameter, primitive.diameter);
    case 'triangle':
      return {
        minX: -primitive.base / 2,
        maxX: primitive.base / 2,
        minY: 0,
        maxY: primitive.height,
        width: primitive.base,
        height: primitive.height,
      };
    case 'polygon':
      return sketchBoundsFromPoints(primitive.points);
    case 'profile':
      return profileBounds(primitive.segments);
    case 'word': {
      const width = Math.max(
        primitive.size,
        primitive.text.length * primitive.size * 0.6,
      );
      return centeredBounds(width, primitive.size);
    }
    case 'sketchAt': {
      const b = sketchPreviewPrimitiveBounds(primitive.primitive);
      return {
        minX: b.minX + primitive.x,
        maxX: b.maxX + primitive.x,
        minY: b.minY + primitive.y,
        maxY: b.maxY + primitive.y,
        width: b.width,
        height: b.height,
      };
    }
    case 'sketchAlias':
      return sketchPreviewPrimitiveBounds(primitive.primitive);
    case 'sketchBoolean': {
      const left = sketchPreviewPrimitiveBounds(primitive.left);
      const right = sketchPreviewPrimitiveBounds(primitive.right);
      const minX = Math.min(left.minX, right.minX);
      const maxX = Math.max(left.maxX, right.maxX);
      const minY = Math.min(left.minY, right.minY);
      const maxY = Math.max(left.maxY, right.maxY);
      return { minX, maxX, minY, maxY, width: maxX - minX, height: maxY - minY };
    }
    case 'sketchRef':
      return emptyBounds();
  }
}

/** Small rounding errors must not leave a visible gap at a closing vertex. */
export function sketchPointsEqual(
  a: [number, number],
  b: [number, number],
): boolean {
  return Math.abs(a[0] - b[0]) <= 1e-7 && Math.abs(a[1] - b[1]) <= 1e-7;
}
