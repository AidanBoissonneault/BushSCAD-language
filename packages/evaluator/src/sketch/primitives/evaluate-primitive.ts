import type { IRPrimitive, SketchPrimitive } from '@bushscad/ir';
import type { EvalCtx } from '../../core/eval-types.js';
import { evalAdvancedSketchPrimitive } from '../eval-sketch-advanced.js';
import {
  evalPathSketchPrimitive,
  evalWrapSketchPrimitive,
} from '../eval-custom-sketch.js';
import { applySketchOrigin } from '../../geometry/eval-sketch-origin.js';
import { evalCirclePrimitive } from './circle/eval-circle-primitive.js';
import { evalInsetPrimitive } from './inset/eval-inset-primitive.js';
import { evalPolygonPrimitive } from './polygon/eval-polygon-primitive.js';
import { evalRectPrimitive } from './rect/eval-rect-primitive.js';
import { evalRoundRectPrimitive } from './roundrect/eval-roundrect-primitive.js';
import { evalSketchExpression } from './eval-sketch-expression.js';
import { evalSketchRefPrimitive } from './sketch-ref/eval-sketch-ref-primitive.js';
import { evalTrianglePrimitive } from './triangle/eval-triangle-primitive.js';
import { evalWordPrimitive } from './word/eval-word-primitive.js';
import type { PrimitiveEvaluator } from './types.js';

type CorePrimitiveKind =
  | 'rect'
  | 'circle'
  | 'roundrect'
  | 'triangle'
  | 'polygon'
  | 'pathSketch'
  | 'wrapSketch'
  | 'word'
  | 'inset'
  | 'sketchRef';

type CorePrimitiveEvaluator<Kind extends CorePrimitiveKind> = (
  primitive: Extract<SketchPrimitive, { kind: Kind }>,
  ctx: EvalCtx,
) => IRPrimitive | null;

const primitiveEvaluators = {
  rect: evalRectPrimitive,
  circle: evalCirclePrimitive,
  roundrect: evalRoundRectPrimitive,
  triangle: evalTrianglePrimitive,
  polygon: evalPolygonPrimitive,
  pathSketch: evalPathSketchPrimitive,
  wrapSketch: evalWrapSketchPrimitive,
  word: evalWordPrimitive,
  inset: evalInsetPrimitive,
  sketchRef: evalSketchRefPrimitive,
} satisfies {
  [Kind in CorePrimitiveKind]: CorePrimitiveEvaluator<Kind>;
};

/** Apply the declared origin after evaluating dimensions and before the
 * primitive is used by an enclosing alias, placement or Boolean operation. */
export function evalPrimitive(
  primitive: SketchPrimitive,
  ctx: EvalCtx,
): IRPrimitive | null {
  const evaluated = evalPrimitiveCore(primitive, ctx);
  if (!evaluated) return null;
  return applySketchOrigin(evaluated, primitive);
}

function evalPrimitiveCore(
  primitive: SketchPrimitive,
  ctx: EvalCtx,
): IRPrimitive | null {
  if (
    primitive.kind === 'sketchBoolean' ||
    primitive.kind === 'sketchAt' ||
    primitive.kind === 'sketchAlias'
  ) {
    return evalSketchExpression(primitive, ctx, evalPrimitive);
  }
  const advanced = evalAdvancedSketchPrimitive(primitive, ctx, evalPrimitive);
  if (advanced.handled) return advanced.primitive;
  const evaluator = primitiveEvaluators[primitive.kind as CorePrimitiveKind] as
    PrimitiveEvaluator | undefined;
  return evaluator ? evaluator(primitive, ctx) : null;
}
