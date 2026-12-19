import type { IRPrimitive, RevolveOp } from '@bushscad/ir';
import {
  bounds2FromPoints,
  findPlantLineSegment,
  normalize2,
  profilePointToRevolveLocal,
  profileVectorToRevolveLocal,
  revolvePlantLineLocalNormal,
} from '@bushscad/ir';
import type { EvalCtx, AnchorFaceDir, PlantAnchorInfo } from './eval-types.js';
import { registerExtrudeProfileAnchor } from '../sketch/eval-profile-anchors.js';

const GEOM_EPS = 1e-7;

type ProfileMetrics = { width: number; height: number; area: number };

/** A circle occupies only part of its bounding square. Rectangular profiles
 * retain the envelope area used by existing placement expressions. */
export function metricsForPrimitive(prim: IRPrimitive): ProfileMetrics | null {
  if (prim.kind === 'rect' || prim.kind === 'roundrect') {
    const { width, height } = prim;
    return { width, height, area: width * height };
  }
  if (prim.kind === 'circle') {
    const width = prim.diameter;
    return { width, height: width, area: Math.PI * (width / 2) ** 2 };
  }
  return null;
}

/** Placement and spacing expressions must see consistent axes before the
 * kernel builds the solid. A missing depth exposes only the two end faces. */
export function registerProfileMetrics(
  ctx: EvalCtx,
  name: string,
  top: ProfileMetrics,
  bottom: ProfileMetrics,
  depth?: number,
): void {
  function face(
    side: AnchorFaceDir,
    normal: string,
    width: number,
    height: number,
    area = width * height,
  ) {
    const key = `${name}.${side}`;
    ctx.faceMetrics.set(key, {
      width,
      height,
      area,
      normal,
      center: { faceRef: key + '.center' },
    });
  }
  face('top', 'z+', top.width, top.height, top.area);
  face('bottom', 'z-', bottom.width, bottom.height, bottom.area);
  if (depth === undefined) return;
  const width = Math.max(top.width, bottom.width);
  const height = Math.max(top.height, bottom.height);
  ctx.solidMetrics.set(name, { width, height, depth });
  face('front', 'y-', width, depth);
  face('back', 'y+', width, depth);
  face('left', 'x-', height, depth);
  face('right', 'x+', height, depth);
}

/** Circular extrusions and nonpositive depths have no rectangular side metrics. */
export function registerObjectMetricsWithDepth(
  ctx: EvalCtx,
  objName: string,
  sketchName: string,
  depth: number,
): void {
  const prim = ctx.sketches.get(sketchName);
  if (!prim) return;
  registerExtrudeProfileAnchor(ctx, objName, prim);
  const metrics = metricsForPrimitive(prim);
  if (!metrics) return;
  const sideDepth =
    depth > 0 && 'width' in prim && 'height' in prim ? depth : undefined;
  registerProfileMetrics(ctx, objName, metrics, metrics, sideDepth);
}

/** Revolve uses the profile's radial extent. A circle spans one radius from the axis. */
export function profileBoundingBox(
  prim: IRPrimitive,
): { xMin: number; xMax: number; yMin: number; yMax: number } | null {
  if (prim.kind === 'rect' || prim.kind === 'roundrect') {
    return { xMin: 0, xMax: prim.width, yMin: 0, yMax: prim.height };
  }
  if (prim.kind === 'circle') {
    const r = prim.diameter / 2;
    return { xMin: 0, xMax: r, yMin: -r, yMax: r };
  }
  if (prim.kind === 'polygon') {
    return bounds2FromPoints(prim.points);
  }
  if (prim.kind === 'profile') {
    return bounds2FromPoints(
      prim.segments.flatMap((seg) => [seg.from, seg.to]),
    );
  }
  if (prim.kind === 'sketchAt') {
    const bounds = profileBoundingBox(prim.primitive);
    return bounds
      ? {
          xMin: bounds.xMin + prim.x,
          xMax: bounds.xMax + prim.x,
          yMin: bounds.yMin + prim.y,
          yMax: bounds.yMax + prim.y,
        }
      : null;
  }
  if (prim.kind === 'sketchBoolean') {
    const left = profileBoundingBox(prim.left);
    const right = profileBoundingBox(prim.right);
    if (!left) return right;
    if (!right) return left;
    return {
      xMin: Math.min(left.xMin, right.xMin),
      xMax: Math.max(left.xMax, right.xMax),
      yMin: Math.min(left.yMin, right.yMin),
      yMax: Math.max(left.yMax, right.yMax),
    };
  }
  return null;
}

/** Plant anchors must follow the profile normal when the revolution axis changes. */
function revolvePlantAnchorForPrimitive(
  prim: IRPrimitive,
  axis: 'x' | 'y' | 'z',
  radiusOffset = 0,
): Omit<PlantAnchorInfo, 'ref'> | null {
  if (prim.kind === 'polygon') {
    if (!prim.plant || prim.points.length === 0) return null;
    const yMin = Math.min(...prim.points.map(([, y]) => y));
    return {
      localPoint: profilePointToRevolveLocal(axis, 0, yMin),
      localNormal: profileVectorToRevolveLocal(axis, 0, -1),
    };
  }
  if (prim.kind === 'sketchRef') return null;

  const segment = findPlantLineSegment(prim);
  if (!segment) return null;

  const [radialNormal] = normalize2(
    segment.to[1] - segment.from[1],
    segment.from[0] - segment.to[0],
  );
  const radialCenter =
    Math.abs(radialNormal) <= GEOM_EPS
      ? 0
      : (segment.from[0] + segment.to[0]) / 2 + radiusOffset;
  const axisCenter = (segment.from[1] + segment.to[1]) / 2;

  return {
    faceName: segment.name,
    localPoint: profilePointToRevolveLocal(axis, radialCenter, axisCenter),
    localNormal: revolvePlantLineLocalNormal(segment.from, segment.to, axis),
  };
}

/** Axis extent and maximum radius approximate the envelope needed by later face references. */
export function registerRevolveMetrics(
  ctx: EvalCtx,
  irName: string,
  sketchName: string,
  radiusOffset?: number,
  around?: RevolveOp['around'],
): void {
  const prim = ctx.sketches.get(sketchName);
  if (!prim) return;
  const bb = profileBoundingBox(prim);
  if (!bb) return;

  const offset = radiusOffset ?? 0;
  const maxRadius = bb.xMax + offset;
  const axisExtent = bb.yMax - bb.yMin;
  const diam = maxRadius * 2;

  const end = {
    width: diam,
    height: diam,
    area: Math.PI * maxRadius * maxRadius,
  };
  registerProfileMetrics(ctx, irName, end, end, axisExtent);

  if (typeof around === 'string') {
    const plant = revolvePlantAnchorForPrimitive(prim, around, offset);
    if (plant) {
      ctx.plantAnchors.set(irName, {
        ref: `${irName}.bottom.center`,
        ...plant,
      });
    }
  }
}
