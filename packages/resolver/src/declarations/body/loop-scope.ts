import type { ForStatement, WithinClause } from '@bushscad/ir';
import { addError } from '../../core/errors.js';
import { Scope } from '../../core/scope.js';
import type { State } from '../../core/types.js';
import { resolveExpr } from '../../references/expressions.js';
import { resolveFaceRef } from '../../references/refs.js';

/** The iterator sees the parent scope. Its bindings become visible to the
 * filter and bounds before we enter the body or enable the loop's auto values. */
export function createLoopScope(
  stmt: ForStatement,
  parent: Scope,
  state: State,
): Scope {
  resolveIterator(stmt.iterator, parent, state);
  const scope = new Scope(parent);
  if (typeof stmt.binding === 'string') scope.define(stmt.binding, 'binding');
  else for (const name of stmt.binding) scope.define(name, 'binding');
  if (stmt.where) resolveExpr(stmt.where, scope, state);
  if (stmt.within) resolveWithin(stmt.within, stmt.iterator.kind, scope, state);
  return scope;
}

/** Visit optional bounds only when authored. The evaluator supplies defaults. */
function resolveIterator(
  iter: ForStatement['iterator'],
  scope: Scope,
  state: State,
): void {
  switch (iter.kind) {
    case 'range':
      if (iter.start) resolveExpr(iter.start, scope, state);
      resolveExpr(iter.end, scope, state);
      if (iter.step) resolveExpr(iter.step, scope, state);
      return;
    case 'grid':
      resolveExpr(iter.cols, scope, state);
      resolveExpr(iter.rows, scope, state);
      resolveGridSpacing(iter, scope, state);
      return;
    case 'radial':
      resolveExpr(iter.count, scope, state);
      if (iter.start) resolveExpr(iter.start, scope, state);
      if (iter.sweep) resolveExpr(iter.sweep, scope, state);
      return;
    default:
      resolveExpr(iter.expr, scope, state);
  }
}

/** A grid accepts a common spacing or separate axis expressions. */
function resolveGridSpacing(
  iter: Extract<ForStatement['iterator'], { kind: 'grid' }>,
  scope: Scope,
  state: State,
): void {
  if (iter.spacing) resolveExpr(iter.spacing, scope, state);
  if (iter.spacingX) resolveExpr(iter.spacingX, scope, state);
  if (iter.spacingY) resolveExpr(iter.spacingY, scope, state);
}

/** Report all missing dimensions before checking the iterator's required arity. */
function resolveWithin(
  within: WithinClause,
  kind: ForStatement['iterator']['kind'],
  scope: Scope,
  state: State,
): void {
  for (const dim of within.dims) {
    if (dim.kind === 'faceDim')
      resolveFaceRef(
        dim.ref,
        scope,
        state,
        dim.span,
        resolveExpr,
        'measurement',
      );
    else resolveExpr(dim.expr, scope, state);
  }
  const expected = kind === 'grid' ? 2 : 1;
  if (within.dims.length !== expected) {
    addError(
      state,
      `'within' expects ${expected} dimension${expected > 1 ? 's' : ''} for a ${kind} loop, got ${within.dims.length}`,
      within.span,
    );
  }
}
