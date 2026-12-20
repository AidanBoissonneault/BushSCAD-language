import type { ASTSourceSpan, IRPrimitive, SketchPrimitive } from '@bushscad/ir';
import { addError } from '../../core/eval-context.js';
import type { EvalCtx } from '../../core/eval-types.js';
import { evalAxisExpr } from '../../expressions/eval-expressions.js';
import { profileClosed } from '../eval-profile-validation.js';
import type { PrimitiveEvaluator } from './types.js';

type Compound = Extract<
  SketchPrimitive,
  { kind: 'sketchBoolean' | 'sketchAlias' | 'sketchAt' }
>;
type Operand = { primitive: IRPrimitive; open?: boolean } | null;

/** Operators and postfix wrappers can nest thousands of times. Finish each
 * node after its children, preserving left-to-right evaluation even if an
 * operand fails. Only leaf primitives carry their own origin option. */
export function evalSketchExpression(
  root: Compound,
  ctx: EvalCtx,
  evalPrimitive: PrimitiveEvaluator,
): IRPrimitive | null {
  const pending: Array<SketchPrimitive | { finish: Compound }> = [root];
  const values: Operand[] = [];
  while (pending.length > 0) {
    const current = pending.pop()!;
    if ('finish' in current) {
      const node = current.finish;
      const last = values.pop()!;
      values.push(
        node.kind === 'sketchBoolean'
          ? combine(node, values.pop()!, last, ctx)
          : wrap(node, last, ctx),
      );
    } else if (current.kind === 'sketchBoolean') {
      pending.push({ finish: current }, current.right, current.left);
    } else if (current.kind === 'sketchAt' || current.kind === 'sketchAlias') {
      pending.push({ finish: current }, current.primitive);
    } else {
      const primitive = evalPrimitive(current, ctx);
      values.push(primitive ? { primitive } : null);
    }
  }
  return values[0]?.primitive ?? null;
}

/** Aliases and translations preserve closure. Evaluate offsets only after a
 * valid child, so a failed sketch cannot add placement diagnostics. */
function wrap(
  node: Exclude<Compound, { kind: 'sketchBoolean' }>,
  child: Operand,
  ctx: EvalCtx,
): Operand {
  if (!child) return null;
  const { primitive, open } = child;
  return node.kind === 'sketchAlias'
    ? { primitive: { kind: 'sketchAlias', name: node.name, primitive }, open }
    : {
        primitive: {
          kind: 'sketchAt',
          primitive,
          x: evalAxisExpr(node.x, 'x', ctx),
          y: evalAxisExpr(node.y, 'y', ctx),
        },
        open,
      };
}

/** Each enclosing Boolean still reports its own operand spans. Carry the
 * closure result upward instead of rescanning the growing left subtree. */
function combine(
  node: Extract<Compound, { kind: 'sketchBoolean' }>,
  left: Operand,
  right: Operand,
  ctx: EvalCtx,
): Operand {
  if (!left || !right) return null;
  const leftOpen = validateOperand(left, node.left.span, ctx);
  const rightOpen = validateOperand(right, node.right.span, ctx);
  return {
    primitive: {
      kind: 'sketchBoolean',
      op: node.op,
      left: left.primitive,
      right: right.primitive,
    },
    open: leftOpen || rightOpen,
  };
}

function validateOperand(
  operand: NonNullable<Operand>,
  span: ASTSourceSpan,
  ctx: EvalCtx,
): boolean {
  const open = operand.open ?? containsOpenProfile(operand.primitive);
  if (open)
    addError(
      ctx,
      'Sketch boolean operands must be closed filled profiles',
      span,
    );
  return open;
}

/** Named sketches can bring in a previously evaluated compound tree without
 * the transient closure information from its original evaluation. */
function containsOpenProfile(root: IRPrimitive): boolean {
  const pending = [root];
  while (pending.length > 0) {
    const primitive = pending.pop()!;
    if (primitive.kind === 'profile' && !profileClosed(primitive)) return true;
    if (primitive.kind === 'sketchAt' || primitive.kind === 'sketchAlias') {
      pending.push(primitive.primitive);
    } else if (primitive.kind === 'sketchBoolean') {
      pending.push(primitive.right, primitive.left);
    }
  }
  return false;
}
