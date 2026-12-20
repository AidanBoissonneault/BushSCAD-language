import type { Expr } from '@bushscad/ir';
import type { EvalCtx, EvalValue } from '../core/eval-types.js';
import { addError } from '../core/eval-context.js';

type Binary = Extract<Expr, { kind: 'binary' }>;
type BinaryOp = Binary['op'];

type Operand = EvalValue | null;
type EvaluateOperand = (expr: Expr, ctx: EvalCtx) => Operand;

/** Literal numbers have the same value in arithmetic and assertion preflight.
 * Leave identifiers, unit conversion and conditional evaluation to the caller. */
function operand(expr: Expr, ctx: EvalCtx, evaluate: EvaluateOperand): Operand {
  return expr.kind === 'number' ? expr.value : evaluate(expr, ctx);
}

// A small bounded call stack costs less than allocating a work list for each
// ordinary formula. The bound affects traversal only, never accepted depth.
const DIRECT_DEPTH = 16;

/** Both modes visit logical operands eagerly and preserve diagnostic order.
 * Runtime expressions recover with zero. Assertion preflight passes null
 * to defer any operation that needs a missing value or invalid arithmetic. */
export function evaluateBinaryTree<Recovery extends 0 | null>(
  root: Binary,
  ctx: EvalCtx,
  evaluate: EvaluateOperand,
  recovery: Recovery,
  depth = 0,
): number | boolean | Recovery {
  if (depth === DIRECT_DEPTH)
    return evaluateDeepTree(root, ctx, evaluate, recovery);
  const left =
    root.left.kind === 'binary'
      ? evaluateBinaryTree(root.left, ctx, evaluate, recovery, depth + 1)
      : operand(root.left, ctx, evaluate);
  const right =
    root.right.kind === 'binary'
      ? evaluateBinaryTree(root.right, ctx, evaluate, recovery, depth + 1)
      : operand(root.right, ctx, evaluate);
  return combine(root, left, right, ctx, recovery);
}

/** Left-associative chains only need the original nodes on the stack.
 * Save an intermediate value when a grouped right operand also branches. */
function evaluateDeepTree<Recovery extends 0 | null>(
  root: Binary,
  ctx: EvalCtx,
  evaluate: EvaluateOperand,
  recovery: Recovery,
): number | boolean | Recovery {
  const pending: Array<Binary | null> = [];
  const lefts: Operand[] = [];
  let current: Expr = root;
  for (;;) {
    while (current.kind === 'binary') {
      pending.push(current);
      current = current.left;
    }
    let result = operand(current, ctx, evaluate);
    while (pending.length) {
      const frame = pending.pop();
      let combined: number | boolean | Recovery;
      if (!frame) {
        combined = combine(pending.pop()!, lefts.pop()!, result, ctx, recovery);
      } else if (frame.right.kind === 'binary') {
        // Resume this operator with its saved left value after the entire
        // right subtree has finished, including any nested groups.
        pending.push(frame, null);
        lefts.push(result);
        current = frame.right;
        break;
      } else {
        combined = combine(
          frame,
          result,
          operand(frame.right, ctx, evaluate),
          ctx,
          recovery,
        );
      }
      if (!pending.length) return combined;
      result = combined;
    }
  }
}

/** Only runtime evaluation reports a type error. Assertion preflight must
 * propagate missing operands even for equality and logical operators. */
function combine<Recovery extends 0 | null>(
  expr: Binary,
  left: Operand,
  right: Operand,
  ctx: EvalCtx,
  recovery: Recovery,
): number | boolean | Recovery {
  if (left === null || right === null) return recovery;
  if (
    (typeof left !== 'number' || typeof right !== 'number') &&
    isNumericBinaryOperator(expr.op)
  ) {
    if (recovery !== null)
      addError(
        ctx,
        `Operator '${expr.op}' requires numeric operands`,
        expr.span,
      );
    return recovery;
  }
  return evalBinaryValue(expr.op, left, right, recovery);
}

/** Equality is strict and logical operators accept truthy values, while
 * arithmetic and ordering require numbers on both sides. */
function isNumericBinaryOperator(op: BinaryOp): boolean {
  return (
    op === '+' ||
    op === '-' ||
    op === '*' ||
    op === '/' ||
    op === '%' ||
    op === '<' ||
    op === '>' ||
    op === '<=' ||
    op === '>='
  );
}

/** Share arithmetic and strict identity rules between assertion and runtime evaluation. */
export function evalBinaryValue<Fallback extends EvalValue | null>(
  op: BinaryOp,
  left: EvalValue,
  right: EvalValue,
  divideByZero: Fallback,
): number | boolean | Fallback {
  switch (op) {
    case '+':
      return (left as number) + (right as number);
    case '-':
      return (left as number) - (right as number);
    case '*':
      return (left as number) * (right as number);
    case '/':
      return (right as number) !== 0
        ? (left as number) / (right as number)
        : divideByZero;
    case '%':
      return (left as number) % (right as number);
    case '==':
      return left === right;
    case '!=':
      return left !== right;
    case '<':
      return (left as number) < (right as number);
    case '>':
      return (left as number) > (right as number);
    case '<=':
      return (left as number) <= (right as number);
    case '>=':
      return (left as number) >= (right as number);
    case '&&':
      return Boolean(left) && Boolean(right);
    case '||':
      return Boolean(left) || Boolean(right);
  }
}
