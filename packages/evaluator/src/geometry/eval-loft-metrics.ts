import type { EvalCtx } from '../core/eval-types.js';
import {
  metricsForPrimitive,
  profileBoundingBox,
  registerProfileMetrics,
} from '../core/eval-metrics.js';

/** The two ends of a loft can have different sizes. Placements need the
 * correct end profile even when the opposite end determines the side span. */
export function registerLoftMetrics(
  ctx: EvalCtx,
  objName: string,
  sketchNames: string[],
  height: number,
): void {
  const bottom = metricBoundsForSketch(ctx, sketchNames[0]);
  const top = metricBoundsForSketch(ctx, sketchNames[sketchNames.length - 1]);
  if (bottom && top) registerProfileMetrics(ctx, objName, top, bottom, height);
}

/** Complex loft profiles still support placement through their bounding box
 * when no analytic face dimensions are available. */
function metricBoundsForSketch(ctx: EvalCtx, name: string | undefined) {
  const prim = name && ctx.sketches.get(name);
  if (!prim) return null;
  const metrics = metricsForPrimitive(prim);
  if (metrics) return metrics;
  const bounds = profileBoundingBox(prim);
  if (!bounds) return null;
  const width = bounds.xMax - bounds.xMin;
  const height = bounds.yMax - bounds.yMin;
  return { width, height, area: width * height };
}
