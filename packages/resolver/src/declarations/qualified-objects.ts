import type { ASTSourceSpan, DrawingDecl, JointDecl } from '@bushscad/ir';
import { addError } from '../core/errors.js';
import type { Scope } from '../core/scope.js';
import type { State } from '../core/types.js';
import { resolveExpr } from '../references/expressions.js';

/** Only the owner lives in the lexical scope. Member names and faces are
 * interpreted later, so even deep paths need only the first separator. */
function ownerName(path: string): string {
  const dot = path.indexOf('.');
  return dot === -1 ? path : path.slice(0, dot);
}

/** Drawing diagnostics retain the authored path and report both endpoints
 * of a dimension in source order, even when they share a missing owner. */
export function resolveDrawing(
  { view, dimensions }: DrawingDecl,
  scope: Scope,
  state: State,
): void {
  if (view.objName && scope.lookup(ownerName(view.objName)) === null) {
    addError(
      state,
      `Undefined object '${view.objName}' in drawing view`,
      view.span,
    );
  }
  for (const { ref, span } of dimensions) {
    if (ref.kind === 'obj_extent') {
      checkDimension(ref.objName, span, scope, state);
    } else {
      checkDimension(ref.fromObjName, span, scope, state);
      checkDimension(ref.toObjName, span, scope, state);
    }
  }
}

function checkDimension(
  path: string,
  span: ASTSourceSpan,
  scope: Scope,
  state: State,
): void {
  if (scope.lookup(ownerName(path)) === null) {
    addError(state, `Undefined object '${path}' in dimension`, span);
  }
}

/** Endpoints can refer to global parts. The joint itself becomes visible
 * only after resolving both ends, the limits and the initial value. */
export function resolveJoint(
  stmt: JointDecl,
  scope: Scope,
  state: State,
): void {
  checkEndpoint(stmt, 'sideA', scope, state);
  checkEndpoint(stmt, 'sideB', scope, state);
  if (stmt.limitMin) resolveExpr(stmt.limitMin, scope, state);
  if (stmt.limitMax) resolveExpr(stmt.limitMax, scope, state);
  if (stmt.defaultValue) resolveExpr(stmt.defaultValue, scope, state);
  scope.define(stmt.name, 'joint');
}

function checkEndpoint(
  stmt: JointDecl,
  side: 'sideA' | 'sideB',
  scope: Scope,
  state: State,
): void {
  const name = ownerName(stmt[side]);
  if (scope.lookup(name) === null && !state.globalParts.has(name)) {
    addError(state, `Undefined object '${name}' in joint ${side}`, stmt.span);
  }
}
