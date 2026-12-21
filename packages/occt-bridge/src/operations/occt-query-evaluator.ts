import type {
  IRAssert,
  IRAssertExpr,
  IRProgram,
  ValidationResult,
} from '@bushscad/ir';
import { ShapeMeasurements } from './shape-measurements.js';
import type { OC } from '../bridge/bridge-types.js';

type ArithmeticOp = Extract<IRAssertExpr, { kind: 'binary' }>['op'];

const COMPARISONS: Record<
  IRAssert['op'],
  (left: number, right: number) => boolean
> = {
  '>=': (left, right) => left >= right,
  '<=': (left, right) => left <= right,
  '>': (left, right) => left > right,
  '<': (left, right) => left < right,
  '==': (left, right) => left === right,
  '!=': (left, right) => left !== right,
};

/** A missing measurement or undefined quotient makes the result unknown. */
function arithmetic(
  op: ArithmeticOp,
  left: number | null,
  right: number | null,
): number | null {
  if (left === null || right === null) return null;
  switch (op) {
    case '+':
      return left + right;
    case '-':
      return left - right;
    case '*':
      return left * right;
    case '/':
      return right === 0 ? null : left / right;
    default:
      return null;
  }
}

/** The build owns the shapes and keeps them alive through validation. */
export class OcctQueryEvaluator {
  constructor(private readonly oc: OC) {}

  /** Keep validation order aligned with the authored assertions, including warnings. */
  validateAssertions(
    program: IRProgram,
    shapeMap: Map<string, OC>,
  ): ValidationResult[] {
    const results: ValidationResult[] = [];
    let measurements: ShapeMeasurements | undefined;
    for (const op of program.ops) {
      if (op.kind !== 'assert') continue;
      measurements ??= new ShapeMeasurements(this.oc, shapeMap);
      results.push(validateAssertion(op, measurements));
    }
    return results;
  }
}

/** Only a known comparison can fail. Preserve the authored message and
 * span even when a measurement is unavailable. */
function validateAssertion(
  op: IRAssert,
  measurements: ShapeMeasurements,
): ValidationResult {
  const left = evaluateOperand(op.left, measurements);
  const right = evaluateOperand(op.right, measurements);
  const passed =
    left === null ||
    right === null ||
    (COMPARISONS[op.op]?.(left, right) ?? false);
  return {
    passed,
    severity: op.severity,
    message:
      op.message ??
      (op.severity === 'warning' ? 'Assertion warning' : 'Assertion failed'),
    span: op.span,
  };
}

/** Visit both operands in source order, even if a measurement fails.
 * Postorder evaluation preserves grouping without consuming the call stack. */
function evaluateOperand(
  root: IRAssertExpr,
  measurements: ShapeMeasurements,
): number | null {
  if (root.kind !== 'binary') return measurements.value(root);
  const pending: (IRAssertExpr | ArithmeticOp)[] = [root];
  const values: (number | null)[] = [];
  while (pending.length > 0) {
    const expr = pending.pop()!;
    if (typeof expr === 'string') {
      const right = values.pop() ?? null;
      const left = values.pop() ?? null;
      values.push(arithmetic(expr, left, right));
    } else if (expr.kind === 'binary') {
      pending.push(expr.op, expr.right, expr.left);
    } else {
      values.push(measurements.value(expr));
    }
  }
  return values[0];
}
