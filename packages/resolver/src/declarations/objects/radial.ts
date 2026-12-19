import type { RadialCutOp, RadialExtrudeOp } from '@bushscad/ir';
import { addError } from '../../core/errors.js';
import type { Scope } from '../../core/scope.js';
import type { State } from '../../core/types.js';
import { resolveExpr } from '../../references/expressions.js';
import { resolveSketchInput } from '../../references/operand-inputs.js';
import { resolveFaceRef, resolveFromRef } from '../../references/refs.js';
import { registerObjectProfileSegments } from './profile-segments.js';

type RadialOperation = RadialExtrudeOp | RadialCutOp;

/** Radial cuts and extrusions resolve axis and extent before optional motion
 * parameters. A profile becomes selectable only after its placement resolves. */
export function resolveRadial(
  op: RadialOperation,
  scope: Scope,
  state: State,
  name: string,
): void {
  resolveSketchInput(op.sketch, scope, state, op.kind);
  if (op.axis && typeof op.axis !== 'string')
    resolveFaceRef(op.axis, scope, state, op.span, resolveExpr, 'revolve-axis');
  resolveRadialExtent(op, scope, state);
  resolveRadialParameters(op, scope, state);
  if (op.from) resolveFromRef(op.from, scope, state, op.span, resolveExpr);
  registerObjectProfileSegments(name, op.sketch, state);
}

/** A bridge may follow a path. A between sweep only needs its endpoints. */
function resolveRadialExtent(
  op: RadialOperation,
  scope: Scope,
  state: State,
): void {
  if (op.extent.kind === 'angle-length') {
    resolveExpr(op.extent.angle, scope, state);
    resolveExpr(op.extent.length, scope, state);
  } else if (op.extent.kind === 'between') {
    resolveFromRef(op.extent.a, scope, state, op.span, resolveExpr);
    resolveFromRef(op.extent.b, scope, state, op.span, resolveExpr);
  } else {
    resolveFromRef(op.extent.from, scope, state, op.span, resolveExpr);
    resolveFromRef(op.extent.to, scope, state, op.span, resolveExpr);
    if (op.extent.along && scope.lookup(op.extent.along) !== 'path') {
      addError(
        state,
        `Undefined path '${op.extent.along}' in radial operation`,
        op.span,
      );
    }
  }
}

/** Automatic sections and built-in curves introduce no expression bindings. */
function resolveRadialParameters(
  op: RadialOperation,
  scope: Scope,
  state: State,
): void {
  if (op.start) resolveExpr(op.start, scope, state);
  if (op.twist) resolveExpr(op.twist, scope, state);
  if (op.taper) resolveExpr(op.taper, scope, state);
  if (op.radius) resolveExpr(op.radius, scope, state);
  if (op.sections.kind === 'expr') resolveExpr(op.sections.value, scope, state);
  if (op.curve.kind !== 'cubic-bezier') return;

  resolveExpr(op.curve.x1, scope, state);
  resolveExpr(op.curve.y1, scope, state);
  resolveExpr(op.curve.x2, scope, state);
  resolveExpr(op.curve.y2, scope, state);
}
