/**
 * @author Aidan Boissonneault
 * @file shape-explorers.ts
 * @purpose Provides shape explorers behavior for the topology in OpenCascade bridge package.
 * @last-edited October 6, 2026
 */

import type { OC } from '../bridge/bridge-types.js';

/**
 * Iterates every face in a shape and releases each temporary face handle.
 * Several OCCT operations need the same TopExp traversal; centralizing it
 * keeps native face and explorer cleanup consistent.
 */
export function forEachShapeFace(
  oc: OC,
  shape: unknown,
  visit: (face: OC) => void,
): void {
  visitShapeFaces(oc, shape, (face) => {
    visit(face);
    return false;
  });
}

/**
 * Visits shape faces until the callback returns true.
 *
 * Why:
 * Some shape scans can stop as soon as they find a matching face. Keeping the
 * short-circuit path here ensures each temporary OCCT face and the explorer are
 * released even when a callback throws or returns early.
 */
export function someShapeFace(
  oc: OC,
  shape: unknown,
  visit: (face: OC) => boolean,
): boolean {
  return visitShapeFaces(oc, shape, visit);
}

/**
 * Owns the explorer and face handles for one synchronous traversal.
 *
 * The callback may return true to stop. Handles are released in `finally`
 * blocks so native OCCT wrappers do not accumulate across builds or failures.
 */
function visitShapeFaces(
  oc: OC,
  shape: unknown,
  visit: (face: OC) => boolean,
): boolean {
  const faceExp = new oc.TopExp_Explorer_2(
    shape,
    oc.TopAbs_ShapeEnum.TopAbs_FACE,
    oc.TopAbs_ShapeEnum.TopAbs_SHAPE,
  );
  try {
    while (faceExp.More()) {
      const face = oc.TopoDS.Face_1(faceExp.Current());
      let shouldStop: boolean;
      try {
        shouldStop = visit(face);
      } finally {
        face.delete?.();
      }
      if (shouldStop) return true;
      faceExp.Next();
    }
    return false;
  } finally {
    faceExp.delete?.();
  }
}
