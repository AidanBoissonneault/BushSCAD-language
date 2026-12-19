import type {
  ASTSourceSpan,
  CallStatement,
  FnCallExpr,
  ObjFromCallDecl,
} from '@bushscad/ir';
import { addError } from '../core/errors.js';
import type { Scope } from '../core/scope.js';
import type { State } from '../core/types.js';
import {
  resolveArguments,
  resolveBindingValue,
  resolveExpr,
} from '../references/expressions.js';
import { requireTargetObject } from './object-target-validation.js';

/** Object-producing and standalone calls use the outer statement span for
 * missing functions. Arguments retain their own source locations. */
export function resolveCall(
  stmt: ObjFromCallDecl | CallStatement,
  scope: Scope,
  state: State,
): void {
  const { call, span } = stmt;
  if (call.name === 'fuse') return resolveFuseCall(call, span, scope, state);
  if (scope.lookup(call.name) === null) {
    addError(state, `Undefined function '${call.name}'`, span);
  }
  resolveArguments(call, scope, state, resolveBindingValue);
}

/**
 * Resolves the built-in `fuse(...)` statement.
 * `fuse` looks like a function call in the grammar, but it mutates OCCT body
 * ownership instead of evaluating a user function. Its arguments must be known
 * solid object names so the evaluator can lower them directly to IR.
 */
function resolveFuseCall(
  call: FnCallExpr,
  span: ASTSourceSpan,
  scope: Scope,
  state: State,
): void {
  if (call.namedArgs.length > 0) {
    addError(state, `fuse(...) only accepts positional object names`, span);
  }
  if (call.args.length < 2) {
    addError(state, `fuse(...) requires at least two object names`, span);
  }
  for (const arg of call.args) {
    if (arg.kind !== 'identifier') {
      addError(state, `fuse(...) arguments must be object names`, arg.span);
      resolveExpr(arg, scope, state);
      continue;
    }
    requireTargetObject(arg.name, scope, state, arg.span, 'fuse');
  }
}
