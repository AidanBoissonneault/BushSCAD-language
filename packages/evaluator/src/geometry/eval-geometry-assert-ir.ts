import type {
  AssertStatement,
  Expr,
  FaceRef,
  IRAssert,
  IRAssertExpr,
} from '@bushscad/ir';
import { toSpan } from '../core/eval-context.js';
import type { EvalCtx } from '../core/eval-types.js';
import { materializeInlineObjectReference } from '../references/eval-face-serialization.js';
import { buildFitOkAssert } from './eval-fit-ok-assert.js';
import { ALL_GEOMETRY_QUERY_FNS } from './geometry-query-sets.js';
import { resolveGeometryIdentifier } from './resolve-geometry-identifier.js';

const COMPARISON_OPS = new Set(['>=', '<=', '>', '<', '==', '!=']);
type ArithmeticOp = Extract<IRAssertExpr, { kind: 'binary' }>['op'];

/** Only comparisons and expanded fits have a representation in deferred IR. */
export function buildIRAssert(
  stmt: AssertStatement,
  ctx: EvalCtx,
): IRAssert | null {
  const cond = stmt.condition;
  if (cond.kind === 'call' && cond.name === 'fit_ok') {
    return buildFitOkAssert(stmt, cond.args, ctx);
  }

  if (cond.kind !== 'binary' || !COMPARISON_OPS.has(cond.op)) return null;

  const left = exprToIRAssertExpr(cond.left, ctx);
  const right = exprToIRAssertExpr(cond.right, ctx);
  if (!left || !right) return null;

  return {
    kind: 'assert',
    left,
    op: cond.op as IRAssert['op'],
    right,
    severity: stmt.severity,
    message: stmt.message,
    span: toSpan(stmt.span),
  };
}

/**
 * Lower arithmetic in source order without recursing through long formulas.
 * Unsupported operators hide their entire subtree, but a missing operand
 * must not suppress inline object references in its sibling.
 */
function exprToIRAssertExpr(root: Expr, ctx: EvalCtx): IRAssertExpr | null {
  const pending: (Expr | ArithmeticOp)[] = [root];
  const values: (IRAssertExpr | null)[] = [];
  while (pending.length > 0) {
    const expr = pending.pop()!;
    if (typeof expr === 'string') {
      const right = values.pop();
      const left = values.pop();
      values.push(
        left && right ? { kind: 'binary', op: expr, left, right } : null,
      );
    } else if (expr.kind === 'unit') {
      pending.push(expr.value);
    } else if (expr.kind === 'binary' && isArithmetic(expr.op)) {
      pending.push(expr.op, expr.right, expr.left);
    } else {
      values.push(assertLeaf(expr, ctx));
    }
  }
  return values[0];
}

function isArithmetic(op: string): op is ArithmeticOp {
  return op === '+' || op === '-' || op === '*' || op === '/';
}

/** Only numeric bindings and named geometry queries can reach the kernel. */
function assertLeaf(expr: Expr, ctx: EvalCtx): IRAssertExpr | null {
  if (expr.kind === 'number') return { kind: 'literal', value: expr.value };
  if (expr.kind === 'identifier') {
    const value = ctx.values.get(expr.name);
    return typeof value === 'number' ? { kind: 'literal', value } : null;
  }
  if (expr.kind !== 'call' || !ALL_GEOMETRY_QUERY_FNS.has(expr.name))
    return null;

  const args: string[] = [];
  for (const arg of expr.args) {
    const value = exprArgToString(arg, ctx);
    if (value !== null) args.push(value);
  }
  if (args.length !== expr.args.length) return null;
  return { kind: 'query', fn: expr.name, args };
}

/** Inline references must emit their objects before the query uses their names. */
function exprArgToString(expr: Expr, ctx: EvalCtx): string | null {
  if (expr.kind === 'identifier')
    return resolveGeometryIdentifier(expr.name, ctx);
  if (expr.kind !== 'faceRef' || expr.chain.length === 0) return null;
  const resolved = materializeInlineObjectReference(expr, ctx);
  return resolved.chain
    .map((seg) => faceRefSegmentToString(seg, ctx))
    .join('.');
}

function faceRefSegmentToString(
  seg: FaceRef['chain'][number],
  ctx: EvalCtx,
): string {
  if (seg.kind === 'name') return resolveGeometryIdentifier(seg.value, ctx);
  if (seg.kind === 'edgeIntersection') {
    const suffix = seg.index === undefined ? '' : `[${seg.index}]`;
    return `(${seg.edges.join(',')})${suffix}`;
  }
  if (seg.kind === 'group') return seg.options.join('.');
  if (seg.kind === 'index') return String(seg.value);
  if (seg.kind === 'wildcard') return '*';
  return `${seg.name}.${seg.arg}`;
}
