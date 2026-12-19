import type { Expr } from '@bushscad/ir';
import type { Scope } from '../core/scope.js';
import type { State } from '../core/types.js';
import { resolveExpr } from '../references/expressions.js';

/** Point diagnostics follow coordinate order in paths, dimensions and profiles. */
export function resolveSketchPoint(
  point: [Expr, Expr],
  scope: Scope,
  state: State,
): void {
  resolveExpr(point[0], scope, state);
  resolveExpr(point[1], scope, state);
}
