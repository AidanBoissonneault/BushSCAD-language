import type { Expr } from '@bushscad/ir';
import type { EvalCtx } from '../core/eval-types.js';
import { evaluateBinaryTree } from '../expressions/eval-binary.js';
import { evalGeometryQuery } from './eval-geometry-query-metrics.js';
import { ALL_GEOMETRY_QUERY_FNS } from './geometry-query-sets.js';

type AssertValue = number | boolean | null;

/** A known false assertion must fail immediately. An unknown result needs
 * the OCCT geometry and must survive as a deferred operation. */
export function tryEvalAssertCondition(
  condition: Expr,
  ctx: EvalCtx,
): boolean | null {
  const value = tryEvalAssertExpr(condition, ctx);
  return value === null ? null : Boolean(value);
}

/** Preflight only observes numbers and booleans. Unit annotations retain
 * their authored value here, in step with the deferred assertion format. */
function tryEvalAssertExpr(expr: Expr, ctx: EvalCtx): AssertValue {
  switch (expr.kind) {
    case 'number':
    case 'bool':
      return expr.value;
    case 'unit':
      return tryEvalAssertExpr(expr.value, ctx);
    case 'identifier':
      return readAssertValue(expr.name, ctx);
    case 'binary':
      return evaluateBinaryTree(expr, ctx, tryEvalAssertExpr, null);
    case 'unary':
      return applyUnary(expr.op, tryEvalAssertExpr(expr.operand, ctx));
    case 'call':
      return ALL_GEOMETRY_QUERY_FNS.has(expr.name)
        ? evalGeometryQuery(expr.name, expr.args, ctx)
        : null;
    default:
      return null;
  }
}

/** Lists, references and strings in the runtime scope cannot be used as measurements. */
function readAssertValue(name: string, ctx: EvalCtx): AssertValue {
  const value = ctx.values.get(name);
  return typeof value === 'number' || typeof value === 'boolean' ? value : null;
}

/** A missing measurement must stay unknown even under logical negation. */
function applyUnary(
  op: Extract<Expr, { kind: 'unary' }>['op'],
  value: AssertValue,
): AssertValue {
  if (value === null) return null;
  if (op === '!') return !value;
  return typeof value === 'number' ? -value : null;
}
