import type { LoftOp, RevolveOp } from '@bushscad/ir';
import { addError } from '../../core/errors.js';
import type { Scope } from '../../core/scope.js';
import type { State } from '../../core/types.js';
import { resolveExpr } from '../../references/expressions.js';
import { resolveSketchInput } from '../../references/operand-inputs.js';
import { resolveFaceRef } from '../../references/refs.js';
import { registerObjectProfileSegments } from './profile-segments.js';

/** Named axes are built in. A selector axis must identify one usable reference. */
export function resolveRevolve(
  op: RevolveOp,
  scope: Scope,
  state: State,
  name: string,
): void {
  resolveSketchInput(op.sketch, scope, state, 'revolve');
  resolveExpr(op.angle, scope, state);
  if (typeof op.around !== 'string') {
    resolveFaceRef(
      op.around,
      scope,
      state,
      op.span,
      resolveExpr,
      'revolve-axis',
    );
  }
  registerObjectProfileSegments(name, op.sketch, state);
}

/** Only the ordered sections contribute selectable faces. The guide controls
 * the path between them and has a distinct missing-sketch diagnostic. */
export function resolveLoft(
  op: LoftOp,
  scope: Scope,
  state: State,
  name: string,
): void {
  if (op.sketches.length < 2) {
    addError(state, `loft requires at least two profile sketches`, op.span);
  }
  for (const sketch of op.sketches) {
    resolveSketchInput(sketch, scope, state, 'loft');
  }
  resolveExpr(op.height, scope, state);
  if (
    op.guide?.kind === 'namedSketch' &&
    scope.lookup(op.guide.name) === null
  ) {
    addError(
      state,
      `Undefined guide sketch '${op.guide.name}' in loft`,
      op.guide.span,
    );
  } else if (op.guide !== null) {
    resolveSketchInput(op.guide, scope, state, 'loft guide');
  }
  registerObjectProfileSegments(name, op.sketches, state);
}
