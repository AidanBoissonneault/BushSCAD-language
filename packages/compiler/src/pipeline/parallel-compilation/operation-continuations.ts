import type { IRAssert, IROp } from '@bushscad/ir';
import type { OperationAccess } from '@bushscad/evaluator';

/**
 * Identifies concrete IR nodes that may discover work after geometry completes.
 * The static operation table is deliberately conservative. Once values
 * and branches are evaluated, ordinary fuses, world transforms, literal
 * assertions, and heals have complete task shapes and need dependency edges,
 * not resumable continuation boundaries.
 */
export function operationNeedsContinuation(
  op: IROp,
  access: OperationAccess,
): boolean {
  if (!access.continuation) return false;
  switch (op.kind) {
    case 'fuse':
    case 'heal':
      return false;
    case 'rotate':
      return typeof op.around !== 'string';
    case 'mirror':
      return op.across.kind !== 'world';
    case 'transform':
      return (
        op.operation.kind === 'rotate' &&
        typeof op.operation.around !== 'string'
      );
    case 'assert':
      return access.schedulingInputs.length > 0 || hasGeometryQuery(op);
    default:
      return true;
  }
}

/** Named queries already supplied scheduling inputs. A query with no
 * resolved owners still needs a continuation, unlike literal arithmetic. */
function hasGeometryQuery(op: IRAssert): boolean {
  const pending = [op.right, op.left];
  while (pending.length) {
    const expr = pending.pop()!;
    if (expr.kind === 'query') return true;
    if (expr.kind === 'binary') pending.push(expr.right, expr.left);
  }
  return false;
}
