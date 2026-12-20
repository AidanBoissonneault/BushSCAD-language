import type {
  ComponentStatement,
  IRSketch,
  TopLevelStatement,
} from '@bushscad/ir';
import { metricsForPlacement, toSpan } from '../core/eval-context.js';
import type { EvalCtx } from '../core/eval-types.js';
import { evalPrimitive } from '../sketch/primitives/evaluate-primitive.js';
import {
  evalSketchPlacementInfo,
  rememberSurfaceBoundSketch,
} from './eval-surface-bound-sketch.js';
import { recordSketchComponentMembers } from '../sketch/eval-sketch-component-members.js';

/**
 * Object operations and UI previews all consume the same sketch maps, so
 * sketch emission is centralized before geometry lowering.
 */
export function emitSketchOp(
  stmt: Extract<ComponentStatement | TopLevelStatement, { kind: 'sketch' }>,
  ctx: EvalCtx,
  irName: string,
): void {
  const { placement, surfaceBound } = evalSketchPlacementInfo(stmt, ctx);
  const prevThisContext = ctx.thisContext;
  if (surfaceBound) {
    ctx.thisContext = metricsForPlacement(ctx, surfaceBound) ?? ctx.thisContext;
  }
  const prim = evalPrimitive(stmt.primitive, ctx);
  ctx.thisContext = prevThisContext;
  if (prim === null) return;
  ctx.sketches.set(irName, prim);
  recordSketchComponentMembers(prim, ctx.sketchComponentMembers);
  ctx.sketchPlacements.set(irName, placement);
  ctx.sketchExplicitPlacements.set(irName, stmt.placement !== undefined);
  rememberSurfaceBoundSketch(ctx, irName, surfaceBound);
  ctx.ops.push({
    kind: 'sketch',
    name: irName,
    primitive: prim,
    placement,
    surfaceBound,
    span: toSpan(stmt.span),
  } satisfies IRSketch);
}
