import type { OC } from '../bridge/bridge-types.js';

/** OpenCascade writes coordinates into individual output parameters.
 * Keep these references for operations that already work in that form. */
export type Bounds = {
  xMin: { current: number };
  xMax: { current: number };
  yMin: { current: number };
  yMax: { current: number };
  zMin: { current: number };
  zMax: { current: number };
};

/** Drawings and scalar queries use a numeric snapshot of the same box. */
export type ShapeBounds = { [K in keyof Bounds]: number };

/** Bounds must be independent of display tessellation. A failed native
 * calculation still owns its box and must propagate to the caller. */
export function readBounds(oc: OC, shape: unknown): Bounds {
  const bbox = new oc.Bnd_Box_1();
  try {
    oc.BRepBndLib.Add(shape, bbox, false);
    const xMin = { current: 0 };
    const yMin = { current: 0 };
    const zMin = { current: 0 };
    const xMax = { current: 0 };
    const yMax = { current: 0 };
    const zMax = { current: 0 };
    bbox.Get(xMin, yMin, zMin, xMax, yMax, zMax);
    return { xMin, xMax, yMin, yMax, zMin, zMax };
  } finally {
    bbox.delete();
  }
}

/** Resolve all axes from one query so callers never retain a native box. */
export function readShapeBounds(oc: OC, shape: unknown): ShapeBounds {
  const b = readBounds(oc, shape);
  return {
    xMin: b.xMin.current,
    xMax: b.xMax.current,
    yMin: b.yMin.current,
    yMax: b.yMax.current,
    zMin: b.zMin.current,
    zMax: b.zMax.current,
  };
}

/** Treat almost coincident faces as candidates for the exact boolean test. */
export function boundsOverlap(a: Bounds, b: Bounds, tol = 1e-6): boolean {
  return (
    a.xMax.current >= b.xMin.current - tol &&
    a.xMin.current <= b.xMax.current + tol &&
    a.yMax.current >= b.yMin.current - tol &&
    a.yMin.current <= b.yMax.current + tol &&
    a.zMax.current >= b.zMin.current - tol &&
    a.zMin.current <= b.zMax.current + tol
  );
}
