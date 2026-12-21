import type { Workplane } from '@bushscad/ir';

/**
 * Alias for the dynamically loaded OpenCascade bindings, whose generated wrapper API is not
 * fully described by static declarations.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type OC = any;

export type Vec3 = [number, number, number];

/** Unplaced sketches use XY unless a workplane overrides the default. */
export function makeDefaultAxis(oc: OC): OC {
  return makeWorkplaneAxis(oc, 'XY');
}

/** Each plane fixes both the normal and the direction of positive sketch X. */
export function makeWorkplaneAxis(oc: OC, workplane: Workplane): OC {
  const dirs: Record<Workplane, { normal: Vec3; x: Vec3 }> = {
    XY: { normal: [0, 0, 1], x: [1, 0, 0] },
    XZ: { normal: [0, -1, 0], x: [1, 0, 0] },
    YZ: { normal: [1, 0, 0], x: [0, 1, 0] },
  };
  const { normal, x } = dirs[workplane];
  const origin = new oc.gp_Pnt_3(0, 0, 0);
  const zDir = new oc.gp_Dir_4(...normal);
  const xDir = new oc.gp_Dir_4(...x);
  const ax2 = new oc.gp_Ax2_2(origin, zDir, xDir);
  origin.delete();
  zDir.delete();
  xDir.delete();
  return ax2;
}

/** The caller owns the returned edge handles after exploration ends. */
export function getEdges(oc: OC, shape: unknown): unknown[] {
  const edges: unknown[] = [];
  const exp = new oc.TopExp_Explorer_2(
    shape,
    oc.TopAbs_ShapeEnum.TopAbs_EDGE,
    oc.TopAbs_ShapeEnum.TopAbs_SHAPE,
  );
  for (; exp.More(); exp.Next()) {
    edges.push(oc.TopoDS.Edge_1(exp.Current()));
  }
  exp.delete();
  return edges;
}

/** Copy endpoint coordinates before releasing their native handles. */
export function readEdgeEndpoints(oc: OC, edge: unknown): [Vec3, Vec3] {
  const firstVertex = oc.TopExp.FirstVertex(edge, true);
  const lastVertex = oc.TopExp.LastVertex(edge, true);
  const firstPoint = oc.BRep_Tool.Pnt(firstVertex);
  const lastPoint = oc.BRep_Tool.Pnt(lastVertex);
  const first: Vec3 = [firstPoint.X(), firstPoint.Y(), firstPoint.Z()];
  const last: Vec3 = [lastPoint.X(), lastPoint.Y(), lastPoint.Z()];
  firstVertex?.delete?.();
  lastVertex?.delete?.();
  firstPoint?.delete?.();
  lastPoint?.delete?.();
  return [first, last];
}
