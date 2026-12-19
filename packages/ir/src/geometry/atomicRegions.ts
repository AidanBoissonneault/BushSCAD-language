import type { IRProfileLoop } from './profileRegions.js';
import { signedArea2d } from './profileRegions.js';
import {
  pointInProfileSegments,
  pointStrictlyInProfileSegments,
} from './profileContainment.js';
import {
  atomicArrangementCoordinates,
  type AtomicArrangementCoordinates,
  lineIntersection,
  polygonEdges,
} from './atomic-region-arrangement.js';

const EPS = 1e-7;

export type IRAtomicRegion = {
  id: string;
  includeLoopIds: string[];
  excludedLoopIds: string[];
  samplePoint: [number, number];
  samplePoints: [number, number][];
  sampleCells: [number, number][][];
  area: number;
};

type Point = [number, number];
type RegionSamples = Pick<IRAtomicRegion, 'samplePoint' | 'sampleCells'>;

/** A body is identified by the loops containing it. The last probe for each
 * membership determines the sort order and therefore its public body name.
 */
export function detectAtomicRegions(loops: IRProfileLoop[]): IRAtomicRegion[] {
  if (!loops.length) return [];
  const grid = atomicArrangementCoordinates(loops);
  const samples = new Map<string, RegionSamples>();
  function record(ids: string[], point: Point) {
    if (!ids.length) return;
    const key = ids.join('\u0000');
    const existing = samples.get(key);
    if (existing) {
      existing.samplePoint = point;
      return existing.sampleCells;
    }
    const sampleCells: Point[][] = [];
    samples.set(key, { samplePoint: point, sampleCells });
    return sampleCells;
  }

  for (const point of grid.points)
    record(containingLoopIds(loops, point), point);
  collectCells(loops, grid, (ids, point) =>
    Number.isFinite(point[0]) && Number.isFinite(point[1])
      ? record(ids, point)
      : samples.get(ids.join('\u0000'))?.sampleCells,
  );
  const allIds = loops.map((loop) => loop.id);

  const regions: IRAtomicRegion[] = [];
  for (const [key, { samplePoint, sampleCells }] of samples) {
    const includeLoopIds = key.split('\u0000');
    regions.push({
      id: 'body',
      includeLoopIds,
      excludedLoopIds: allIds.filter((id) => !includeLoopIds.includes(id)),
      samplePoint,
      samplePoints: approximateRegionPolygon(loops, includeLoopIds),
      sampleCells,
      area: sampleCells.reduce(
        (sum, cell) => sum + Math.abs(signedArea2d(cell)),
        0,
      ),
    });
  }
  regions.sort(regionSort);
  regions.forEach((region, i) => {
    region.id = 'body_' + (i + 1);
  });
  return regions;
}

/** Explicit planar cells avoid depending on unstable coplanar Boolean results. */
export function sampleCellsForRegion(
  loops: IRProfileLoop[],
  includeLoopIds: string[],
): [number, number][][] {
  const cells: Point[][] = [];
  const key = includeLoopIds.join('\u0000');
  collectCells(loops, atomicArrangementCoordinates(loops), (ids) =>
    ids.join('\u0000') === key ? cells : undefined,
  );
  return cells;
}

/** Classify each center once. Only materialize a polygon for a requested region. */
function collectCells(
  loops: IRProfileLoop[],
  { xs, ys }: AtomicArrangementCoordinates,
  destination: (ids: string[], center: Point) => Point[][] | undefined,
): void {
  for (let i = 1; i < xs.length; i++) {
    const left = xs[i - 1],
      right = xs[i];
    for (let j = 1; j < ys.length; j++) {
      const bottom = ys[j - 1],
        top = ys[j];
      const center: Point = [(left + right) / 2, (bottom + top) / 2];
      destination(containingLoopIds(loops, center), center)?.push([
        [left, bottom],
        [right, bottom],
        [right, top],
        [left, top],
      ]);
    }
  }
}

/** Prefer strict containment so a shared boundary cannot steal an interior pick. */
export function selectAtomicRegionContainingPoint(
  loops: IRProfileLoop[],
  regions: IRAtomicRegion[],
  point: [number, number],
): IRAtomicRegion | null {
  const strictKey = membership(
    loops,
    point,
    pointStrictlyInProfileSegments,
  ).join('\u0000');
  const key = strictKey || containingLoopIds(loops, point).join('\u0000');
  if (!key) return null;
  return (
    regions.find((region) => region.includeLoopIds.join('\u0000') === key) ??
    null
  );
}

/** Canonical ordering keeps membership keys independent of declaration order. */
export function containingLoopIds(
  loops: IRProfileLoop[],
  point: [number, number],
): string[] {
  return membership(loops, point, pointInProfileSegments);
}

function membership(
  loops: IRProfileLoop[],
  point: Point,
  contains: typeof pointInProfileSegments,
): string[] {
  const ids: string[] = [];
  for (const loop of loops) {
    if (contains(point, loop.segments)) ids.push(loop.id);
  }
  return ids.sort();
}

/** Clipping supplies a preview outline while cells preserve the excluded areas. */
function approximateRegionPolygon(
  loops: IRProfileLoop[],
  includeLoopIds: string[],
): [number, number][] {
  const included = includeLoopIds
    .map((id) => loops.find((loop) => loop.id === id))
    .filter((loop): loop is IRProfileLoop => Boolean(loop));
  if (included.length === 0) return [];
  return included
    .slice(1)
    .reduce(
      (polygon, loop) => clipPolygon(polygon, loop.samplePoints),
      included[0].samplePoints,
    );
}

/** Each clip edge retains the interior half-plane according to the loop winding. */
function clipPolygon(
  subject: [number, number][],
  clip: [number, number][],
): [number, number][] {
  let output = subject;
  const orientation = Math.sign(signedArea2d(clip)) || 1;
  for (const [a, b] of polygonEdges(clip)) {
    const input = output;
    output = [];
    for (let i = 0; i < input.length; i++) {
      const current = input[i];
      const previous = input[(i + input.length - 1) % input.length];
      const currentInside = insideHalfPlane(current, a, b, orientation);
      const previousInside = insideHalfPlane(previous, a, b, orientation);
      if (currentInside !== previousInside)
        output.push(lineIntersection(previous, current, a, b));
      if (currentInside) output.push(current);
    }
  }
  return output;
}

function insideHalfPlane(
  point: [number, number],
  a: [number, number],
  b: [number, number],
  orientation: number,
): boolean {
  const cross =
    (b[0] - a[0]) * (point[1] - a[1]) - (b[1] - a[1]) * (point[0] - a[0]);
  return orientation >= 0 ? cross >= -EPS : cross <= EPS;
}

function regionSort(a: IRAtomicRegion, b: IRAtomicRegion): number {
  return (
    a.samplePoint[0] - b.samplePoint[0] ||
    a.samplePoint[1] - b.samplePoint[1] ||
    a.includeLoopIds.length - b.includeLoopIds.length
  );
}
