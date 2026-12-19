import type { SketchDecl } from '@bushscad/ir';
import { addError } from '../core/errors.js';
import {
  sketchAliasConflicts,
  type AliasConflicts,
} from './sketch-component-aliases.js';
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
  resolveOperand(stmt, scope, state);
}

/** Group duplicate diagnostics by the Boolean that introduced them, without
 * moving them ahead of that operand's compact dimensions. */
function resolveOperand(
  stmt: SketchDecl,
  scope: Scope,
  state: State,
  conflicts?: AliasConflicts,
): void {
  resolveCompactSketchDimensions(stmt.primitive, scope, state);
  if (stmt.primitive.kind === 'sketchBoolean') {
    conflicts ??= sketchAliasConflicts(stmt.primitive);
    const errors = conflicts.get(stmt.primitive);
    if (errors)
      for (const { path, span } of errors)
        addError(
          state,
          "Duplicate sketch component alias '" + path + "'",
          span,
        );
  }
  resolveSketchPrimitive(stmt, scope, state, (primitive) =>
    resolveOperand({ ...stmt, primitive }, scope, state, conflicts),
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
