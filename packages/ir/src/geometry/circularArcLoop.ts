import { arcCenterCandidates } from './geometry.js';

export type CircularArc = {
  from: [number, number];
  to: [number, number];
  radius: number;
  clockwise: boolean;
};

export type CircularArcLoopFailureReason =
  | 'wrong-segment-count'
  | 'degenerate'
  | 'open-loop'
  | 'mixed-radius'
  | 'mixed-center'
  | 'inconsistent-winding'
  | 'not-full-revolution';

export type CircularArcLoopAnalysis =
  | {
      recognized: true;
      center: [number, number];
      radius: number;
      endpointKeys: { from: string; to: string }[];
    }
  | { recognized: false; reason: CircularArcLoopFailureReason };

const FULL_TURN = Math.PI * 2;

/** Only one complete revolution can replace the source arcs without changing geometry. */
export function analyzeCircularArcLoop(
  arcs: CircularArc[],
  tolerance = 1e-7,
): CircularArcLoopAnalysis {
  if (arcs.length < 2) return failure('wrong-segment-count');
  if (!arcs.every((arc) => validArc(arc, tolerance))) {
    return failure('degenerate');
  }
  const vertexKeys = circularArcEndpointKeys(arcs, tolerance);
  const ordered = orderedArcCycle(arcs, vertexKeys);
  if (!ordered) return failure('open-loop');
  if (!joinsAreClosed(ordered, tolerance)) {
    return failure('open-loop');
  }
  if (!ordered.every((arc) => arc.clockwise === ordered[0].clockwise)) {
    return failure('inconsistent-winding');
  }
  const radius = stableAverage(ordered.map((arc) => arc.radius));
  if (!ordered.every((arc) => near(arc.radius, radius, tolerance))) {
    return failure('mixed-radius');
  }
  const centers: [number, number][] = [];
  for (const arc of ordered) {
    const candidate = directedArcCenter(arc);
    if (!candidate) return failure('degenerate');
    centers.push(candidate);
  }
  const center = averagePoint(centers);
  if (
    centers.some((candidate) => pointDistance(candidate, center) > tolerance) ||
    ordered.some(
      (arc) =>
        !pointHasRadius(arc.from, center, radius, tolerance) ||
        !pointHasRadius(arc.to, center, radius, tolerance),
    )
  ) {
    return failure('mixed-center');
  }
  const sweep = ordered.reduce(
    (sum, arc) => sum + directedArcSweep(center, arc),
    0,
  );
  const angleTolerance = tolerance * Math.max(10, ordered.length * 4);
  if (Math.abs(sweep - FULL_TURN) > angleTolerance) {
    return failure('not-full-revolution');
  }
  return {
    recognized: true,
    center,
    radius,
    endpointKeys: vertexKeys,
  };
}

/** The winding selects the minor arc when two centers satisfy the chord. */
export function directedArcCenter(arc: CircularArc): [number, number] | null {
  const candidates = arcCenterCandidates(arc.from, arc.to, arc.radius);
  if (!candidates) return null;
  return (
    candidates.find(
      (center) => directedArcSweep(center, arc) <= Math.PI + 1e-10,
    ) ?? candidates[0]
  );
}

/** A deterministic start vertex keeps the traversal stable when a profile is reordered. */
function orderedArcCycle(
  arcs: CircularArc[],
  keys: { from: string; to: string }[],
): CircularArc[] | null {
  const incident = arcIncidence(keys);
  if (!incidenceIsOneCycle(incident, arcs.length)) return null;
  const startVertex = [...incident.keys()].sort()[0];
  const firstIndex = incident.get(startVertex)![0];
  return walkArcCycle(arcs, keys, incident, startVertex, firstIndex);
}

/** Each endpoint needs its incident arcs in declaration order to break traversal ties. */
function arcIncidence(
  keys: { from: string; to: string }[],
): Map<string, number[]> {
  const incident = new Map<string, number[]>();
  keys.forEach(({ from, to }, index) => {
    if (from === to) return;
    for (const key of [from, to]) {
      const indices = incident.get(key);
      if (indices) indices.push(index);
      else incident.set(key, [index]);
    }
  });
  return incident;
}

function incidenceIsOneCycle(
  incident: Map<string, number[]>,
  arcCount: number,
): boolean {
  return (
    incident.size === arcCount &&
    [...incident.values()].every((indices) => indices.length === 2)
  );
}

/** Degree two also permits disconnected rings, so the walk must consume every arc. */
function walkArcCycle(
  arcs: CircularArc[],
  keys: { from: string; to: string }[],
  incident: Map<string, number[]>,
  startVertex: string,
  firstIndex: number,
): CircularArc[] | null {
  const used = new Set<number>();
  const ordered: CircularArc[] = [];
  let vertex = startVertex;
  let arcIndex = firstIndex;
  while (!used.has(arcIndex)) {
    used.add(arcIndex);
    const oriented = orientArc(arcs[arcIndex], keys[arcIndex], vertex);
    if (!oriented) return null;
    ordered.push(oriented.arc);
    vertex = oriented.nextVertex;
    const next = (incident.get(vertex) ?? []).find((index) => !used.has(index));
    if (next === undefined) break;
    arcIndex = next;
  }
  return used.size === arcs.length && vertex === startVertex ? ordered : null;
}

/** Walking an arc backwards reverses its winding as well as its endpoints. */
function orientArc(
  arc: CircularArc,
  keys: { from: string; to: string },
  vertex: string,
): { arc: CircularArc; nextVertex: string } | null {
  if (keys.from === vertex) {
    return { arc, nextVertex: keys.to };
  }
  if (keys.to !== vertex) return null;
  return {
    arc: {
      from: arc.to,
      to: arc.from,
      radius: arc.radius,
      clockwise: !arc.clockwise,
    },
    nextVertex: keys.from,
  };
}

function validArc(arc: CircularArc, tolerance: number): boolean {
  const chord = pointDistance(arc.from, arc.to);
  return (
    Number.isFinite(arc.radius) &&
    arc.radius > tolerance &&
    chord > tolerance &&
    chord <= arc.radius * 2 + tolerance
  );
}

/** Transitive clustering can join endpoints farther apart than the modeling tolerance. */
function joinsAreClosed(arcs: CircularArc[], tolerance: number): boolean {
  return arcs.every(
    (arc, index) =>
      pointDistance(arc.to, arcs[(index + 1) % arcs.length].from) <= tolerance,
  );
}

function pointHasRadius(
  point: [number, number],
  center: [number, number],
  radius: number,
  tolerance: number,
): boolean {
  return near(pointDistance(point, center), radius, tolerance);
}

/** A reversed sweep must not cancel another arc when checking full coverage. */
function directedArcSweep(center: [number, number], arc: CircularArc): number {
  const start = Math.atan2(arc.from[1] - center[1], arc.from[0] - center[0]);
  const end = Math.atan2(arc.to[1] - center[1], arc.to[0] - center[0]);
  return normalizeAngle(arc.clockwise ? start - end : end - start);
}

function normalizeAngle(angle: number): number {
  let normalized = angle;
  while (normalized < 0) normalized += FULL_TURN;
  while (normalized >= FULL_TURN) normalized -= FULL_TURN;
  return normalized;
}

function near(first: number, second: number, tolerance: number): boolean {
  return Math.abs(first - second) <= tolerance;
}

function averagePoint(points: [number, number][]): [number, number] {
  return [
    stableAverage(points.map((point) => point[0])),
    stableAverage(points.map((point) => point[1])),
  ];
}

/** Sort the temporary values before summing so input order cannot change rounding. */
function stableAverage(values: number[]): number {
  const ordered = values.sort((first, second) => first - second);
  return ordered.reduce((sum, value) => sum + value, 0) / ordered.length;
}

function pointDistance(
  first: [number, number],
  second: [number, number],
): number {
  return Math.hypot(first[0] - second[0], first[1] - second[1]);
}

function failure(
  reason: CircularArcLoopFailureReason,
): CircularArcLoopAnalysis {
  return { recognized: false, reason };
}

/** Solver noise can separate coincident endpoints. Keep authored pair order so
 * transitive joins retain the same vertex keys even at large world offsets.
 */
function circularArcEndpointKeys(arcs: CircularArc[], tolerance: number) {
  const points: [number, number][] = [];
  for (const arc of arcs) points.push(arc.from, arc.to);
  const parents = points.map((_, i) => i);
  for (let i = 0; i < points.length; i++) {
    const first = points[i];
    for (let j = i + 1; j < points.length; j++) {
      const second = points[j];
      if (Math.abs(first[0] - second[0]) > tolerance) continue;
      if (pointDistance(first, second) <= tolerance) {
        parents[root(parents, j)] = root(parents, i);
      }
    }
  }
  return arcs.map((_, i) => ({
    from: `vertex_${root(parents, 2 * i)}`,
    to: `vertex_${root(parents, 2 * i + 1)}`,
  }));
}

function root(parents: number[], index: number): number {
  while (parents[index] !== index) {
    parents[index] = parents[parents[index]];
    index = parents[index];
  }
  return index;
}
