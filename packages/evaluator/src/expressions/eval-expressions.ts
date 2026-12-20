import type {
  Expr,
  FaceRef,
  IRFontRef,
  IRPlacement,
  PosRef,
} from '@bushscad/ir';
import type { EvalCtx, EvalValue } from '../core/eval-types.js';
import { addError } from '../core/eval-context.js';
import { evalAutoExpr } from './eval-auto-expression.js';
import {
  evalFaceRefExpr,
  evalFaceRefListExpr,
} from '../references/eval-face-expressions.js';
import { type SelectionContext } from '../references/eval-resolved-selection.js';
import { resolveTemplateExpression } from './template/eval-template-expression.js';
import { applyBinaryOperator, evaluateBinaryTree } from './eval-binary.js';
import { resolveIdentifier } from './identifier/eval-identifier.js';
import { resolveUnitExpression } from './unit/eval-unit-expression.js';
import { resolveThisExpression } from './this/eval-this-expression.js';
import {
  resolvePlacement,
  resolvePositionPlacement,
  resolveAxisExpression,
} from './placement/eval-placement.js';
import {
  evaluateNumberExpression,
  evaluateStringExpression,
  evaluateFontExpression,
  evaluateBooleanExpression,
} from './values/eval-expression-values.js';

export { evalEnvDecl, unitToMm } from './eval-environment-values.js';
export {
  FACE_WORDS,
  asFaceRefValue,
  evalFaceRefExpr,
  serializeAnchorTarget,
  serializeFaceRef,
  serializeFaceRefSegments,
} from '../references/eval-face-expressions.js';

/** Only the selected ternary branch may access the current context.
 * Other expression forms retain their own evaluation and recovery rules. */
export function evalExpr(expr: Expr, ctx: EvalCtx): EvalValue {
  switch (expr.kind) {
    case 'number':
    case 'string':
    case 'bool':
      return expr.value;
    case 'template':
      return resolveTemplateExpression(expr, ctx, evalExpr);
    case 'list':
      return expr.items.map((item) => evalExpr(item, ctx));
    case 'tuple':
      return [evalNum(expr.x, ctx), evalNum(expr.y, ctx)] as const;
    case 'identifier':
      return resolveIdentifier(expr, ctx);
    case 'binary':
      return evaluateBinaryTree(expr, ctx, evalOperand, applyBinaryOperator);
    case 'unary':
      return evalUnary(expr, ctx);
    case 'ternary':
      return evalExpr(expr.condition, ctx)
        ? evalExpr(expr.then, ctx)
        : evalExpr(expr.else, ctx);
    case 'unit':
      return resolveUnitExpression(expr, ctx, evalNum);
    case 'this':
      return resolveThisExpression(expr, ctx);
    case 'faceRef':
      return evalFaceRefExpr(expr, ctx);
    case 'faceRefList':
      return evalFaceRefListExpr(expr, ctx);
    case 'pos':
      return resolvePositionPlacement(expr, ctx, evalNum);
    case 'call':
      addError(ctx, `User-defined function calls not yet supported`, expr.span);
      return 0;
    case 'auto':
      return evalAutoExpr(expr, ctx);
  }
  return 0;
}

// Long formulas are mostly numbers and variables. Keep identifier lookup in
// its usual handler so missing names and tags use the same resolution order.
function evalOperand(expr: Expr, ctx: EvalCtx): EvalValue {
  if (expr.kind === 'number') return expr.value;
  if (expr.kind === 'identifier') return resolveIdentifier(expr, ctx);
  return evalExpr(expr, ctx);
}

/** Logical negation accepts truthy values. Numeric negation must not coerce strings. */
function evalUnary(
  expr: Extract<Expr, { kind: 'unary' }>,
  ctx: EvalCtx,
): EvalValue {
  const value = evalExpr(expr.operand, ctx);
  if (expr.op === '!') return !value;
  if (typeof value !== 'number') {
    addError(ctx, `Unary '-' requires a numeric operand`, expr.span);
    return 0;
  }
  return -value;
}

/** Evaluates a face or position reference as an IR placement. */
export function evalPlacement(
  ref: FaceRef | PosRef,
  ctx: EvalCtx,
  selectionContext: SelectionContext = 'placement',
): IRPlacement {
  return resolvePlacement(ref, ctx, evalNum, selectionContext);
}

/** Evaluates a position reference as an IR placement. */
export function evalPosToPlacement(
  ref: PosRef,
  ctx: EvalCtx,
  selectionContext: SelectionContext = 'placement',
): IRPlacement {
  return resolvePositionPlacement(ref, ctx, evalNum, selectionContext);
}

/** Resolves auto within an x or y placement expression. */
export function evalAxisExpr(
  expr: Expr,
  axis: 'x' | 'y',
  ctx: EvalCtx,
): number {
  return resolveAxisExpression(expr, axis, ctx, evalNum);
}

/** Evaluates a finite numeric expression. */
export function evalNum(expr: Expr, ctx: EvalCtx): number {
  return evaluateNumberExpression(expr, ctx, evalExpr);
}

/** Evaluates an expression as a string. */
export function evalStr(expr: Expr, ctx: EvalCtx): string {
  return evaluateStringExpression(expr, ctx, evalExpr);
}

/** Evaluates an expression as a font reference. */
export function evalFont(expr: Expr | undefined, ctx: EvalCtx): IRFontRef {
  return evaluateFontExpression(expr, ctx, evalExpr);
}

/** Evaluates an expression as a boolean. */
export function evalBool(expr: Expr, ctx: EvalCtx): boolean {
  return evaluateBooleanExpression(expr, ctx, evalExpr);
}
