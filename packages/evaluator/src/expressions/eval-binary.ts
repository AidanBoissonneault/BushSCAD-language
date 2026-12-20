import type { Expr } from '@bushscad/ir';
import type { EvalCtx, EvalValue } from '../core/eval-types.js';
import { addError } from '../core/eval-context.js';

type Binary = Extract<Expr, { kind: 'binary' }>;
type BinaryOp = Binary['op'];

type EvalOperand<Value> = (expr: Expr, ctx: EvalCtx) => Value;
type Combine<Value> = (
  node: Binary,
  left: Value,
  right: Value,
  ctx: EvalCtx,
) => Value;

// A small bounded call stack costs less than allocating a work list for each
// ordinary formula. The bound affects traversal only, never accepted depth.
const DIRECT_DEPTH = 16;

/** Evaluate both operands in source order, including logical operands.
 * A ternary remains a single operand so its evaluator chooses the branch. */
export function evaluateBinaryTree<Value>(
  root: Binary,
  ctx: EvalCtx,
  evaluate: EvalOperand<Value>,
  combine: Combine<Value>,
  depth = 0,
): Value {
  if (depth === DIRECT_DEPTH)
    return evaluateDeepTree(root, ctx, evaluate, combine);
  const left =
    root.left.kind === 'binary'
      ? evaluateBinaryTree(root.left, ctx, evaluate, combine, depth + 1)
      : evaluate(root.left, ctx);
  const right =
    root.right.kind === 'binary'
      ? evaluateBinaryTree(root.right, ctx, evaluate, combine, depth + 1)
      : evaluate(root.right, ctx);
  return combine(root, left, right, ctx);
}

/** Left-associative chains only need the original nodes on the stack.
 * Save an intermediate value when a grouped right operand also branches. */
function evaluateDeepTree<Value>(
  root: Binary,
  ctx: EvalCtx,
  evaluate: EvalOperand<Value>,
  combine: Combine<Value>,
): Value {
  const pending: Array<Binary | null> = [];
  const lefts: Value[] = [];
  let current: Expr = root;
  for (;;) {
    while (current.kind === 'binary') {
      pending.push(current);
      current = current.left;
    }
    let result = evaluate(current, ctx);
    while (pending.length) {
      const frame = pending.pop();
      if (!frame) {
        result = combine(pending.pop()!, lefts.pop()!, result, ctx);
      } else if (frame.right.kind === 'binary') {
        // The marker resumes this operator with the saved left value once
        // the entire right subtree, including nested groups, has finished.
        pending.push(frame, null);
        lefts.push(result);
        current = frame.right;
        break;
      } else {
        result = combine(frame, result, evaluate(frame.right, ctx), ctx);
      }
    }
    if (!pending.length) return result;
  }
}

/** Runtime arithmetic diagnoses invalid types and recovers with zero.
 * Assertion preflight must be able to defer the same operation instead. */
export function applyBinaryOperator(
  expr: Binary,
  left: EvalValue,
  right: EvalValue,
  ctx: EvalCtx,
): EvalValue {
  if (
    (typeof left !== 'number' || typeof right !== 'number') &&
    isNumericBinaryOperator(expr.op)
  ) {
    addError(ctx, `Operator '${expr.op}' requires numeric operands`, expr.span);
    return 0;
  }
  return evalBinaryValue(expr.op, left, right, 0);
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
export function evalBinaryValue(
  op: BinaryOp,
  left: EvalValue,
  right: EvalValue,
  divideByZero: EvalValue,
): EvalValue {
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

/** Arithmetic that needs runtime recovery cannot settle an assertion early. */
export function evalAssertBinaryValue(
  op: BinaryOp,
  left: number | boolean,
  right: number | boolean,
): number | boolean | null {
  if (
    isNumericBinaryOperator(op) &&
    (typeof left !== 'number' || typeof right !== 'number')
  ) {
    return null;
  }
  if (op === '/' && right === 0) return null;
  const value = evalBinaryValue(op, left, right, 0);
  return typeof value === 'number' || typeof value === 'boolean' ? value : null;
}
