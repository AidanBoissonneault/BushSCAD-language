import type { SketchDecl } from '@bushscad/ir';
import type { Scope } from '../core/scope.js';
import type { State } from '../core/types.js';
import { resolveExpr } from '../references/expressions.js';
import { resolveFromRef } from '../references/refs.js';
import { resolveSketchPrimitive } from './resolve-sketch-primitive.js';
import { resolveCompactSketchDimensions } from './resolve-compact-sketch-dimensions.js';
import { registerSketchSegmentNames } from './sketch-segment-names.js';

/** Nested operands must resolve their own dimensions and selectors before the enclosing placement. */
export function resolveSketch(
  stmt: SketchDecl,
  scope: Scope,
  state: State,
): void {
  resolveCompactSketchDimensions(stmt.primitive, scope, state);
  resolveSketchPrimitive(stmt, scope, state, (primitive) =>
    resolveSketch({ ...stmt, primitive }, scope, state),
  );
  registerSketchSegmentNames(stmt, state);
  resolveSketchPlacement(stmt, scope, state);
}

function resolveSketchPlacement(
  stmt: SketchDecl,
  scope: Scope,
  state: State,
): void {
  if (!stmt.placement) return;
  resolveFromRef(
    stmt.placement.face,
    scope,
    state,
    stmt.span,
    resolveExpr,
    stmt.placement.mode === 'on' ? 'sketch-on-surface' : 'placement',
  );
  if (stmt.placement.angle) resolveExpr(stmt.placement.angle, scope, state);
}
