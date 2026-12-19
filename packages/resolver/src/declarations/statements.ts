import type { TopLevelStatement } from '@bushscad/ir';
import type { Scope } from '../core/scope.js';
import type { State } from '../core/types.js';
import { resolvePart } from './body/resolve-body.js';
import { resolveDrawing } from './drawing/resolve-drawing.js';
import { sharedHandlers, type StatementHandlers } from './shared-statements.js';

const handlers: StatementHandlers<TopLevelStatement> = {
  ...sharedHandlers,
  part: resolvePart,
  refPart: resolvePart,
  drawing: resolveDrawing,
};

/** Parts create child scopes. Other declarations use the bindings collected
 * before file resolution, with no source-order rebinding. */
export function resolveTopStmt<K extends TopLevelStatement['kind']>(
  stmt: Extract<TopLevelStatement, { kind: K }>,
  scope: Scope,
  state: State,
): void {
  const kind: K = stmt.kind;
  handlers[kind]?.(stmt, scope, state, false);
}
