import type {
  SketchDecl,
  SketchPrimitive,
  SketchBooleanPrimitive,
} from '@bushscad/ir';
import { addError } from '../core/errors.js';
import type { Scope } from '../core/scope.js';
import type { State } from '../core/types.js';
import { resolveExpr } from '../references/expressions.js';
import { resolveFromRef } from '../references/refs.js';
import {
  sketchAliasConflicts,
  type AliasConflicts,
} from './sketch-component-aliases.js';
import {
  type CompoundSketch,
  resolveSketchPrimitive,
  resolveSketchModifier,
} from './resolve-sketch-primitive.js';
import { resolveCompactSketchDimensions } from './resolve-compact-sketch-dimensions.js';
import {
  combinedSegments,
  registerLeafSegments,
  type SegmentKind,
} from './sketch-segment-names.js';

type Pending = {
  node: CompoundSketch;
  parent?: Pending;
  right?: SketchPrimitive;
  dimensions: boolean;
  left?: SegmentKind;
};

/** A long Boolean expression must not consume one JS call frame per term.
 * Keep the declaration and its placement shared across all operands. */
export function resolveSketch(
  stmt: SketchDecl,
  scope: Scope,
  state: State,
): void {
  let node = stmt.primitive;
  let pending: Pending | undefined;
  let conflicts: AliasConflicts | undefined;
  let dimensions = true;
  while (true) {
    const nested: boolean =
      dimensions && resolveCompactSketchDimensions(node, scope, state);
    if (node.kind === 'sketchBoolean') {
      conflicts ??= sketchAliasConflicts(node);
      reportConflicts(node, conflicts, state);
      pending = {
        node,
        parent: pending,
        right: node.right,
        dimensions: nested,
      };
      node = node.left;
      dimensions = nested;
    } else if ('primitive' in node) {
      pending = { node, parent: pending, dimensions: nested };
      // Only placement forwards compact dimensions through a unary operation.
      dimensions = node.kind !== 'sketchAt' || nested;
      node = node.primitive;
    } else {
      resolveSketchPrimitive(node, stmt.name, scope, state);
      const segments = registerLeafSegments(stmt.name, node, state);
      resolveSketchPlacement(stmt, scope, state);
      pending = completeBranch(pending, segments, stmt, scope, state);
      if (!pending?.right) return;
      node = pending.right;
      pending.right = undefined;
      dimensions = pending.dimensions;
    }
  }
}

/** A modifier can finish as soon as its child resolves. A Boolean must
 * keep its left profile visible until the right operand has been checked. */
function completeBranch(
  pending: Pending | undefined,
  segments: SegmentKind,
  stmt: SketchDecl,
  scope: Scope,
  state: State,
): Pending | undefined {
  while (pending && !pending.right) {
    resolveSketchModifier(pending.node, scope, state);
    segments = combinedSegments(pending.node, pending.left, segments);
    if (segments === 'named')
      state.profileSketchSegments.set(stmt.name, pending.node);
    resolveSketchPlacement(stmt, scope, state);
    pending = pending.parent;
  }
  if (pending) pending.left = segments;
  return pending;
}

/** Compact dimensions precede conflicts on each operand. The conflict index
 * is built once but each diagnostic is emitted in its own scope. */
function reportConflicts(
  node: SketchBooleanPrimitive,
  conflicts: AliasConflicts,
  state: State,
): void {
  const errors = conflicts.get(node);
  if (errors)
    for (const { path, span } of errors)
      addError(state, `Duplicate sketch component alias '${path}'`, span);
}

/** An inline object in the next expression or placement can observe the
 * most recently completed profile, even before the full sketch is bound. */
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
