import type { BinaryExpr, Expr, FnCallExpr } from '@bushscad/ir';
import { addError } from '../core/errors.js';
import type { Scope } from '../core/scope.js';
import type { State } from '../core/types.js';
import {
  resolveFaceRef,
  resolvePosRef,
  resolveRepeatableFaceRef,
} from './refs.js';

/** Resolve both conditional branches and every operand in source order. Only
 * evaluation may prune a branch based on the value of its condition. */
export function resolveExpr(expr: Expr, scope: Scope, state: State): void {
  switch (expr.kind) {
    case 'identifier':
      if (
        scope.lookup(expr.name) === null &&
        !state.globalAnchors.has(expr.name)
      )
        addError(state, `Undefined variable '${expr.name}'`, expr.span);
      return;
    case 'binary':
      return resolveBinary(expr, scope, state);
    case 'unary':
      return resolveExpr(expr.operand, scope, state);
    case 'unit':
      return resolveExpr(expr.value, scope, state);
    case 'ternary':
      resolveExpr(expr.condition, scope, state);
      resolveExpr(expr.then, scope, state);
      return resolveExpr(expr.else, scope, state);
    case 'number':
    case 'bool':
    case 'string':
      return;
    default:
      return resolveCompound(expr, scope, state);
  }
}

/** Long arithmetic chains can exceed the JS call stack. Visit the left side
 * first, keeping only pending right operands. Simple pairs need no array. */
function resolveBinary(expr: BinaryExpr, scope: Scope, state: State): void {
  if (expr.left.kind !== 'binary' && expr.right.kind !== 'binary') {
    resolveExpr(expr.left, scope, state);
    return resolveExpr(expr.right, scope, state);
  }
  const pending: Expr[] = [];
  let term: Expr | undefined = expr;
  while (term) {
    while (term.kind === 'binary') {
      pending.push(term.right);
      term = term.left;
    }
    resolveExpr(term, scope, state);
    term = pending.pop();
  }
}

/** Call arguments and container elements are ordinary expressions, even if
 * the outer expression was used as a selector-valued binding. */
function resolveCompound(expr: Expr, scope: Scope, state: State): void {
  switch (expr.kind) {
    case 'list':
      for (const item of expr.items) resolveExpr(item, scope, state);
      return;
    case 'template':
      for (const part of expr.parts) {
        if (part.kind === 'expression')
          resolveExpr(part.expression, scope, state);
      }
      return;
    case 'tuple':
      resolveExpr(expr.x, scope, state);
      return resolveExpr(expr.y, scope, state);
    case 'call':
      return resolveArguments(expr, scope, state);
    default:
      return resolveSpatialExpression(expr, scope, state);
  }
}

/** Spatial expressions depend on the enclosing part, loop and selector scope. */
function resolveSpatialExpression(
  expr: Expr,
  scope: Scope,
  state: State,
): void {
  switch (expr.kind) {
    case 'faceRef':
      return resolveFaceRef(expr, scope, state, expr.span, resolveExpr);
    case 'faceRefList':
      return resolveRepeatableFaceRef(
        expr,
        scope,
        state,
        expr.span,
        resolveExpr,
      );
    case 'pos':
      return resolvePosRef(expr, scope, state, resolveExpr);
    case 'this':
      if (!state.inComponent)
        addError(
          state,
          "'this.' used outside of component or part body",
          expr.span,
        );
      return;
    case 'auto':
      if (!state.inWithinLoop && !state.inComponent)
        addError(
          state,
          "'auto' requires a 'within' loop or a parent-face context",
          expr.span,
        );
  }
}

/** Both expression calls and placements check ordinary positional arguments
 * before named arguments, even when an argument looks like a selector. */
export function resolveArguments(
  call: Pick<FnCallExpr, 'args' | 'namedArgs'>,
  scope: Scope,
  state: State,
): void {
  for (const arg of call.args) resolveExpr(arg, scope, state);
  for (const { value } of call.namedArgs) resolveExpr(value, scope, state);
}
