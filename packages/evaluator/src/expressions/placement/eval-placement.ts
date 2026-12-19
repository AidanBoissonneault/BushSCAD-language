import type { Expr, FaceRef, IRPlacement, PosRef } from '@bushscad/ir';
import type { EvalCtx } from '../../core/eval-types.js';
import { isFaceRefValue, isIRPlacement } from '../../core/eval-types.js';
import { autoDistribution } from '../../core/eval-auto-fixed-terms.js';
import {
  evalResolvedSelection,
  type SelectionContext,
} from '../../references/eval-resolved-selection.js';
import {
  materializeInlineObjectReference,
  serializeFaceRef,
  serializeFaceRefSegments,
} from '../../references/eval-face-expressions.js';
import type { EvalNumberExpression } from '../evaluation-contract.js';

/** Aliases and inline geometry must resolve before a face can be linked to its owner. */
export function resolvePlacement(
  ref: FaceRef | PosRef,
  ctx: EvalCtx,
  evalNumber: EvalNumberExpression,
  selectionContext: SelectionContext = 'placement',
): IRPlacement {
  if (ref.kind === 'pos')
    return resolvePositionPlacement(ref, ctx, evalNumber, selectionContext);
  const alias = ref.inlineOperation
    ? null
    : ctx.spatialAliases.get(spatialAliasKey(ref));
  if (alias) return { ...alias };
  const resolvedRef = materializeInlineObjectReference(ref, ctx);
  const selection = evalResolvedSelection(resolvedRef, ctx, selectionContext);
  if (resolvedRef.chain.length === 1 && resolvedRef.chain[0].kind === 'name') {
    const tag = ctx.tags.get(resolvedRef.chain[0].value);
    if (tag) return { faceRef: tag.label, selection };
    const val = ctx.values.get(resolvedRef.chain[0].value);
    if (isIRPlacement(val)) return val;
    if (isFaceRefValue(val)) return { faceRef: val.label, selection };
    return {
      faceRef: `${ctx.names.get(resolvedRef.chain[0].value) ?? resolvedRef.chain[0].value}.center`,
      selection,
    };
  }
  const placement: IRPlacement = {
    faceRef: serializeFaceRef(resolvedRef, ctx),
    selection,
  };
  if (faceRefRoot(resolvedRef) === 'origin')
    placement.workplane = ctx.workplane;
  if (resolvedRef.surfaceAngle !== undefined) {
    placement.surfaceAngleDeg = evalNumber(resolvedRef.surfaceAngle, ctx);
  }
  return placement;
}

/** Alias keys use authored names so generated loop names cannot change lookup. */
function spatialAliasKey(ref: FaceRef): string {
  return serializeFaceRefSegments(ref.chain, {} as EvalCtx, false);
}

/** Copy the base placement before applying offsets so other alias users keep the original anchor. */
export function resolvePositionPlacement(
  ref: PosRef,
  ctx: EvalCtx,
  evalNumber: EvalNumberExpression,
  selectionContext: SelectionContext = 'placement',
): IRPlacement {
  let base: IRPlacement;
  if (Array.isArray(ref.anchor)) {
    base = {
      faceRef: `${evalNumber(ref.anchor[0], ctx)},${evalNumber(ref.anchor[1], ctx)},${evalNumber(ref.anchor[2], ctx)}`,
    };
  } else if (ref.anchor.inlineOperation) {
    const resolvedAnchor = materializeInlineObjectReference(ref.anchor, ctx);
    base = {
      faceRef: serializeFaceRef(resolvedAnchor, ctx),
      selection: evalResolvedSelection(resolvedAnchor, ctx, selectionContext),
    };
  } else {
    base = ctx.spatialAliases.get(spatialAliasKey(ref.anchor)) ?? {
      faceRef: serializeFaceRef(ref.anchor, ctx),
      selection: evalResolvedSelection(ref.anchor, ctx, selectionContext),
    };
  }
  const p: IRPlacement = { ...base };
  if (!Array.isArray(ref.anchor) && faceRefRoot(ref.anchor) === 'origin') {
    p.workplane = ctx.workplane;
  }
  if (!Array.isArray(ref.anchor) && ref.anchor.surfaceAngle !== undefined) {
    p.surfaceAngleDeg = evalNumber(ref.anchor.surfaceAngle, ctx);
  }
  if (ref.x !== undefined)
    p.offsetX = resolveAxisExpression(ref.x, 'x', ctx, evalNumber);
  if (ref.y !== undefined)
    p.offsetY = resolveAxisExpression(ref.y, 'y', ctx, evalNumber);
  if (ref.radius !== undefined) p.radius = evalNumber(ref.radius, ctx);
  if (ref.angle !== undefined) p.angleDeg = evalNumber(ref.angle, ctx);
  if (ref.offset !== undefined) p.offsetZ = evalNumber(ref.offset, ctx);
  return p;
}

function faceRefRoot(ref: FaceRef): string | null {
  const first = ref.chain.find((segment) => segment.kind === 'name');
  return first?.kind === 'name' ? first.value : null;
}

/** A within loop supplies its own distribution. Only unplanned axes share the remaining parent dimension. */
export function resolveAxisExpression(
  expr: Expr,
  axis: 'x' | 'y',
  ctx: EvalCtx,
  evalNumber: EvalNumberExpression,
): number {
  const prevAxis = ctx.autoAxis;
  const prevAutoContext = ctx.autoContext;
  ctx.autoAxis = axis;
  let restoreContext = false;
  if (!ctx.autoGroups && ctx.thisContext) {
    const { count, terms } = autoDistribution(expr);
    if (count) {
      const dim = axis === 'y' ? ctx.thisContext.height : ctx.thisContext.width;
      const share = (dim - fixedTermsSum(terms, ctx, evalNumber)) / count;
      ctx.autoContext = { ...(ctx.autoContext ?? {}), [axis]: share };
      restoreContext = true;
    }
  }
  const value = evalNumber(expr, ctx);
  if (restoreContext) ctx.autoContext = prevAutoContext;
  ctx.autoAxis = prevAxis;
  return value;
}

/** An offset shared by several slots consumes space only once. */
function fixedTermsSum(
  terms: ReturnType<typeof autoDistribution>['terms'],
  ctx: EvalCtx,
  evalNumber: EvalNumberExpression,
): number {
  let total = 0;
  for (const term of terms) {
    total += term.sign * evalNumber(term.expr, ctx);
  }
  return total;
}
