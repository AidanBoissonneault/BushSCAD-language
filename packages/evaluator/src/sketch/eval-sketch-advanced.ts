import type {
  ASTSourceSpan,
  Expr,
  IRPrimitive,
  SketchPrimitive,
} from '@bushscad/ir';
import { addError } from '../core/eval-context.js';
import { evalNum } from '../expressions/eval-expressions.js';
import type { EvalCtx } from '../core/eval-types.js';
import { evalEllipseSketch } from './eval-ellipse-sketch.js';
import { clonePrimitive } from '../geometry/eval-primitive-clone.js';
import type { PrimitiveEvaluator } from './primitives/types.js';

type AdvancedSketchResult =
  { handled: true; primitive: IRPrimitive | null } | { handled: false };

/** A recognized operation may fail validation. Only unrecognized forms
 * should fall through to the core primitive handlers. */
export function evalAdvancedSketchPrimitive(
  prim: SketchPrimitive,
  ctx: EvalCtx,
  evalPrimitive: PrimitiveEvaluator,
): AdvancedSketchResult {
  switch (prim.kind) {
    case 'ellipse':
      return {
        handled: true,
        primitive: evalEllipseSketch(prim, ctx),
      };
    case 'splineSketch':
      return {
        handled: true,
        primitive: evalSplineSketch(prim.points, prim.span, ctx),
      };
    case 'sketchConstruction':
      return {
        handled: true,
        primitive: evalConstructionSketch(prim.primitive, ctx, evalPrimitive),
      };
    case 'sketchOffset':
      return {
        handled: true,
        primitive: evalSketchOffset(
          prim.primitive,
          prim.distance,
          prim.span,
          ctx,
          evalPrimitive,
        ),
      };
    case 'sketchFillet':
      return {
        handled: true,
        primitive: evalSketchFillet(
          prim.primitive,
          prim.radius,
          prim.span,
          ctx,
          evalPrimitive,
        ),
      };
    case 'unsupportedSketch':
      return {
        handled: true,
        primitive: evalUnsupportedSketchOperation(
          prim.operation,
          prim.span,
          ctx,
        ),
      };
    default:
      return { handled: false };
  }
}

/** Preserve placement and alias structure even when the sketch only
 * supplies construction lines for previews and constraints. */
function evalConstructionSketch(
  primitive: SketchPrimitive,
  ctx: EvalCtx,
  evalPrimitive: PrimitiveEvaluator,
): IRPrimitive | null {
  const evaluated = evalPrimitive(primitive, ctx);
  return evaluated ? clonePrimitive(evaluated, markConstruction) : null;
}

/** Keep exact offsets limited to shapes whose dimensions can be adjusted
 * analytically. Evaluate the distance before the operand for diagnostics. */
function evalSketchOffset(
  primitive: SketchPrimitive,
  distanceExpr: Expr,
  span: ASTSourceSpan,
  ctx: EvalCtx,
  evalPrimitive: PrimitiveEvaluator,
): IRPrimitive | null {
  const distance = evalNum(distanceExpr, ctx);
  const evaluated = evalPrimitive(primitive, ctx);
  if (!evaluated) return null;
  if (evaluated.kind === 'rect') {
    return {
      ...evaluated,
      width: evaluated.width + distance * 2,
      height: evaluated.height + distance * 2,
    };
  }
  if (evaluated.kind === 'circle') {
    return { kind: 'circle', diameter: evaluated.diameter + distance * 2 };
  }
  if (evaluated.kind === 'roundrect') {
    return {
      ...evaluated,
      width: evaluated.width + distance * 2,
      height: evaluated.height + distance * 2,
      radius: evaluated.radius + distance,
    };
  }
  addError(
    ctx,
    'offset(...) exact sketch support currently requires rect, circle, or roundrect input.',
    span,
  );
  return null;
}

/** Rectangles have an exact rounded representation. Reject other inputs
 * instead of approximating their boundary. */
function evalSketchFillet(
  primitive: SketchPrimitive,
  radiusExpr: Expr,
  span: ASTSourceSpan,
  ctx: EvalCtx,
  evalPrimitive: PrimitiveEvaluator,
): IRPrimitive | null {
  const radius = evalNum(radiusExpr, ctx);
  const evaluated = evalPrimitive(primitive, ctx);
  if (!evaluated) return null;
  if (evaluated.kind === 'rect') {
    return {
      kind: 'roundrect',
      width: evaluated.width,
      height: evaluated.height,
      radius,
    };
  }
  addError(
    ctx,
    'fillet(...) exact sketch support currently requires rect input.',
    span,
  );
  return null;
}

/** Only a two-point spline can be lowered to the supported straight segment. */
function evalSplineSketch(
  points: [Expr, Expr][],
  span: ASTSourceSpan,
  ctx: EvalCtx,
): IRPrimitive | null {
  const coords = points.map(
    ([x, y]) => [evalNum(x, ctx), evalNum(y, ctx)] as [number, number],
  );
  if (coords.length === 2) {
    return {
      kind: 'profile',
      segments: [
        { kind: 'line', name: 'spline_1', from: coords[0], to: coords[1] },
      ],
    };
  }
  addError(
    ctx,
    'spline(...) exact sketch support currently requires exactly two points.',
    span,
  );
  return null;
}

/** Keep recognized but unsupported calls attached to the caller's span. */
function evalUnsupportedSketchOperation(
  operation: string,
  span: ASTSourceSpan,
  ctx: EvalCtx,
): IRPrimitive | null {
  addError(
    ctx,
    `${operation}(...) is recognized but has no exact sketch geometry implementation yet.`,
    span,
  );
  return null;
}

/** Exclude non-segment leaves from filled wires while retaining every
 * profile segment as construction geometry. */
function markConstruction(primitive: IRPrimitive): IRPrimitive {
  if (primitive.kind === 'profile') {
    return {
      ...primitive,
      segments: primitive.segments.map((segment) => ({
        ...segment,
        construction: true,
      })),
    };
  }
  return { kind: 'profile', segments: [] };
}
