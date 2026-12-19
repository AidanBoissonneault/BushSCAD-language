export type Point2 = readonly [number, number];
export type Point3 = readonly [number, number, number];

export interface Bounds2 {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
}

export interface Bounds3 extends Bounds2 {
  zMin: number;
  zMax: number;
}

/** Sketch metrics and preview framing must agree on empty and nonfinite input. */
export function bounds2FromPoints(
  points: Iterable<readonly [number, number, ...number[]]>,
): Bounds2 | null {
  let xMin = Infinity;
  let xMax = -Infinity;
  let yMin = Infinity;
  let yMax = -Infinity;
  for (const [x, y] of points) {
    xMin = Math.min(xMin, x);
    xMax = Math.max(xMax, x);
    yMin = Math.min(yMin, y);
    yMax = Math.max(yMax, y);
  }
  return Number.isFinite(xMin) ? { xMin, xMax, yMin, yMax } : null;
}

/** Reuse the XY bounds contract so an empty point set never acquires a fabricated depth. */
export function bounds3FromPoints(points: Point3[]): Bounds3 | null {
  const xyBounds = bounds2FromPoints(points);
  if (!xyBounds) return null;
  let zMin = points[0][2];
  let zMax = points[0][2];
  for (let i = 1; i < points.length; i++) {
    const z = points[i][2];
    zMin = Math.min(zMin, z);
    zMax = Math.max(zMax, z);
  }
  return { ...xyBounds, zMin, zMax };
}

/** Degenerate directions need a stable fallback to keep placement transforms finite. */
export function normalize2(x: number, y: number): [number, number] {
  const len = Math.hypot(x, y);
  if (!Number.isFinite(len) || len <= 1e-9) return [0, -1];
  return [x / len, y / len];
}

/** The selected axis determines which local coordinate represents height. */
export function profilePointToRevolveLocal(
  axis: 'x' | 'y' | 'z',
  radius: number,
  height: number,
): [number, number, number] {
  switch (axis) {
    case 'x':
      return [height, radius, 0];
    case 'y':
      return [radius, height, 0];
    case 'z':
      return [radius, 0, height];
  }
}

/** Revolve normals must use the same axis permutation as profile points. */
export function profileVectorToRevolveLocal(
  axis: 'x' | 'y' | 'z',
  radial: number,
  axial: number,
): [number, number, number] {
  return profilePointToRevolveLocal(axis, radial, axial);
}

/** The directed plant line fixes which side of a revolved profile faces outward. */
export function revolvePlantLineLocalNormal(
  from: Point2,
  to: Point2,
  axis: 'x' | 'y' | 'z',
): [number, number, number] {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const [radial, axial] = normalize2(dy, -dx);
  return profileVectorToRevolveLocal(axis, radial, axial);
}

/** Both centers satisfy the chord, so the caller must choose using its winding convention. */
export function arcCenterCandidates(
  from: Point2,
  to: Point2,
  radius: number,
): [number, number][] | null {
  const [x0, y0] = from;
  const [x1, y1] = to;
  const dx = x1 - x0;
  const dy = y1 - y0;
  const chord = Math.hypot(dx, dy);
  if (chord === 0 || radius <= 0) return null;
  const halfChord = chord / 2;
  const hSq = radius * radius - halfChord * halfChord;
  if (hSq < 0) return null;
  const mx = (x0 + x1) / 2;
  const my = (y0 + y1) / 2;
  const h = Math.sqrt(Math.max(0, hSq));
  const px = -dy / chord;
  const py = dx / chord;
  return [
    [mx + px * h, my + py * h],
    [mx - px * h, my - py * h],
  ];
}
