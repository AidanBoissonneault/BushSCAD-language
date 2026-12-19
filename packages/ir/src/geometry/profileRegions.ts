import type {
  IRArcSegment,
  IRClosedBody,
  IRProfileSegment,
} from '../sketch/sketchIr.js';
import {
  pointInProfileSegments,
  profileArcCenter,
} from './profileContainment.js';
import { sampleArcAroundCenter2d } from './arcSampling.js';
import { analyzeCircularArcLoop } from './circularArcLoop.js';
import { sampleEllipseSegment } from './ellipseGeometry.js';

const EPS = 1e-7;
const ARC_STEPS = 24;

export type IRProfileLoop = {
  id: string;
  segments: IRProfileSegment[];
  segmentNames: string[];
  samplePoints: [number, number][];
  area: number;
};

/** The evaluator and bridge need stable body IDs even when construction lines interrupt a path. */
export function detectProfileLoops(
  segments: IRProfileSegment[],
): IRProfileLoop[] {
  return closedChains(segments).map(loopFromSegments);
}

/** Closure checks only need connectivity. Defer curve sampling until callers need loop areas. */
function closedChains(segments: IRProfileSegment[]): IRProfileSegment[][] {
  const loops: IRProfileSegment[][] = [];
  let current: IRProfileSegment[] = [];
  for (const segment of segments) {
    if (segment.construction) continue;
    if (
      current.length > 0 &&
      !pointsEqual(current[current.length - 1].to, segment.from)
    ) {
      current = [];
    }
    current.push(segment);
    if (pointsEqual(current[0].from, segment.to)) {
      loops.push(current);
      current = [];
    }
  }
  return loops;
}

/** A circular profile can close even if its arcs were authored out of order. */
export function profileSegmentsAreClosed(
  segments: IRProfileSegment[],
): boolean {
  const solidSegments = segments.filter((item) => !item.construction);
  const solidCount = solidSegments.length;
  if (solidCount === 0) return true;
  if (
    solidSegments.every((segment) => segment.kind === 'arc') &&
    analyzeCircularArcLoop(solidSegments, EPS).recognized
  ) {
    return true;
  }
  return (
    closedChains(solidSegments).reduce(
      (sum, chain) => sum + chain.length,
      0,
    ) === solidCount
  );
}

/** Nested outlines must select the smallest enclosing body, preserving source order on ties. */
export function selectLoopContainingPoint(
  loops: IRProfileLoop[],
  point: [number, number],
): IRProfileLoop | null {
  return (
    loops
      .filter((loop) => pointInProfileSegments(point, loop.segments))
      .sort((a, b) => Math.abs(a.area) - Math.abs(b.area))[0] ?? null
  );
}

/** Construction geometry remains available for references even when a body is excluded. */
export function selectedProfileSegments(
  segments: IRProfileSegment[],
  bodies: IRClosedBody[] | undefined,
  selectedNames?: string[],
): IRProfileSegment[] {
  if (!bodies || bodies.length === 0) return segments;
  const selected = selectedNames?.length
    ? bodies.filter((body) => selectedNames.includes(body.name ?? body.id))
    : bodies.filter((body) => !body.ignored);
  const names = new Set(selected.flatMap((body) => body.segmentNames));
  return segments.filter(
    (segment) => segment.construction || names.has(segment.name),
  );
}

function loopFromSegments(
  segments: IRProfileSegment[],
  index: number,
): IRProfileLoop {
  const samplePoints = sampleLoop(segments);
  return {
    id: `body_${index + 1}`,
    segments,
    segmentNames: segments.map((segment) => segment.name),
    samplePoints,
    area: signedArea2d(samplePoints),
  };
}

/** Shared endpoints and the closing seam should contribute only once to the polygon. */
function sampleLoop(segments: IRProfileSegment[]): [number, number][] {
  const points: [number, number][] = [];
  for (const segment of segments) {
    const sampled =
      segment.kind === 'line'
        ? [segment.from, segment.to]
        : segment.kind === 'arc'
          ? sampleArc(segment)
          : sampleEllipseSegment(segment);
    for (const point of sampled) {
      if (
        points.length === 0 ||
        !pointsEqual(points[points.length - 1], point)
      ) {
        points.push(point);
      }
    }
  }
  if (points.length > 1 && pointsEqual(points[0], points[points.length - 1])) {
    points.pop();
  }
  return points;
}

function sampleArc(segment: IRArcSegment): [number, number][] {
  const center = profileArcCenter(segment);
  return sampleArcAroundCenter2d(
    center,
    segment.from,
    segment.to,
    segment.radius,
    segment.clockwise,
    ARC_STEPS,
  );
}

/** Half-open crossings avoid counting a shared vertex twice. */
export function pointInPolygon2d(
  point: readonly [number, number],
  polygon: readonly (readonly [number, number])[],
): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i];
    const b = polygon[j];
    const crosses = a[1] > point[1] !== b[1] > point[1];
    if (
      crosses &&
      point[0] < ((b[0] - a[0]) * (point[1] - a[1])) / (b[1] - a[1]) + a[0]
    ) {
      inside = !inside;
    }
  }
  return inside;
}

/** Preserve winding so loop partitioning can distinguish opposite orientations. */
export function signedArea2d(points: [number, number][]): number {
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const current = points[i];
    const next = points[(i + 1) % points.length];
    area += current[0] * next[1] - next[0] * current[1];
  }
  return area / 2;
}

function pointsEqual(a: [number, number], b: [number, number]): boolean {
  return Math.abs(a[0] - b[0]) <= EPS && Math.abs(a[1] - b[1]) <= EPS;
}
