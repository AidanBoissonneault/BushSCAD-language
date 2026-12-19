import type { PlaceStatement } from '@bushscad/ir';
import type { Scope } from '../core/scope.js';
import type { State } from '../core/types.js';
import { addError } from '../core/errors.js';
import { resolveArguments, resolveExpr } from '../references/expressions.js';
import { resolveFromRef } from '../references/refs.js';

const PLACEABLE_KINDS = new Set(['component', 'part', 'fn', 'obj', 'shape']);

/** Validate the source before the placement arguments, anchors and rotation.
 * A missing source must not hide errors in the placement itself. */
export function resolvePlace(
  stmt: PlaceStatement,
  scope: Scope,
  state: State,
): void {
  const sourceKind = scope.lookup(stmt.component);
  if (sourceKind === null || !PLACEABLE_KINDS.has(sourceKind)) {
    addError(
      state,
      `Undefined placeable '${stmt.component}' in place`,
      stmt.span,
    );
  }
  resolveArguments(stmt, scope, state);
  resolvePlaceRefs(stmt, scope, state);
  if (stmt.rotate) resolvePlacementRotation(stmt.rotate, scope, state);
}

/** A standalone source anchor belongs to the placed component. Qualified
 * source anchors and placement targets resolve in the caller's scope. */
function resolvePlaceRefs(
  stmt: PlaceStatement,
  scope: Scope,
  state: State,
): void {
  if (stmt.target)
    resolveFromRef(stmt.target, scope, state, stmt.span, resolveExpr);
  const source = stmt.sourceAnchor;
  if (!source || (source.kind === 'faceRef' && source.chain.length === 1))
    return;
  resolveFromRef(source, scope, state, stmt.span, resolveExpr);
}

/** Axis-specific rotations leave omitted coordinates implicit. */
function resolvePlacementRotation(
  rotate: NonNullable<PlaceStatement['rotate']>,
  scope: Scope,
  state: State,
): void {
  if (rotate.kind === 'default') {
    resolveExpr(rotate.angle, scope, state);
    return;
  }
  if (rotate.x) resolveExpr(rotate.x, scope, state);
  if (rotate.y) resolveExpr(rotate.y, scope, state);
  if (rotate.z) resolveExpr(rotate.z, scope, state);
}
