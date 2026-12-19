import type { PathDecl } from '@bushscad/ir';
import type { Scope } from '../core/scope.js';
import type { State } from '../core/types.js';
import { addError } from '../core/errors.js';
import { resolvePathPoints } from '../references/operand-inputs.js';

/** A declared path needs two points. Keep checking coordinates after a
 * length diagnostic so missing variables are still reported in order. */
export function resolvePathDecl(
  stmt: PathDecl,
  scope: Scope,
  state: State,
): void {
  if (stmt.primitive.points.length < 2) {
    addError(
      state,
      `path '${stmt.name}' requires at least 2 points`,
      stmt.span,
    );
  }
  resolvePathPoints(stmt.primitive, scope, state);
}
