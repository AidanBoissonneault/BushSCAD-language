import type {
  ASTSourceSpan,
  ComponentBody,
  ComponentStatement,
  FnDecl,
  MetadataAssignment,
} from '@bushscad/ir';
import type { Scope } from '../core/scope.js';
import type { State } from '../core/types.js';
import { addError } from '../core/errors.js';
import { resolveBindingValue } from '../references/expressions.js';
import { checkFunctionOutput } from './object-name-collisions.js';

type FunctionChecks = {
  state: State;
  returnErrors?: { message: string; span: ASTSourceSpan }[];
  metadata?: MetadataAssignment[];
};

type ReturnContext = 'function' | 'nested' | 'invalid';

/** Defaults refer to the defining scope. Keep the diagnostic order of the
 * original passes without walking the same body for each kind of error. */
export function resolveFn(stmt: FnDecl, scope: Scope, state: State): void {
  for (const param of stmt.params) {
    if (param.default) resolveBindingValue(param.default, scope, state);
  }
  const checks: FunctionChecks = { state };
  checkBody(stmt.body, checks, 'function');
  if (checks.returnErrors) {
    for (const error of checks.returnErrors)
      addError(state, error.message, error.span);
  }
  if (checks.metadata) {
    for (const assignment of checks.metadata) {
      const target =
        assignment.target.kind === 'part' ? 'part' : assignment.target.name;
      addError(
        state,
        `${target}.${assignment.property} is only valid as a direct statement inside a part body`,
        assignment.span,
      );
    }
  }
}

/** Only a return block shares its parent's output names. Branches, loops and
 * nested functions start fresh, even inside an invalid return. */
function checkBody(
  body: ComponentBody,
  checks: FunctionChecks,
  context: ReturnContext,
  seen = new Set<string>(),
): void {
  let returned = false;
  for (let index = 0; index < body.statements.length; index++) {
    const stmt = body.statements[index];
    if (stmt.kind === 'return') {
      checkReturn(
        stmt.span,
        checks,
        context,
        returned,
        index === body.statements.length - 1,
      );
      returned = true;
      checkBody(
        stmt.body,
        checks,
        context === 'function' ? 'nested' : 'invalid',
        seen,
      );
    } else {
      checkStatement(stmt, checks, context, seen);
    }
  }
}

/** Stop cascading return errors inside an already invalid return, but keep
 * checking name collisions and metadata there. */
function checkStatement(
  stmt: ComponentStatement,
  checks: FunctionChecks,
  context: ReturnContext,
  seen: Set<string>,
): void {
  const nested = context === 'invalid' ? 'invalid' : 'nested';
  switch (stmt.kind) {
    case 'fn':
      return checkBody(
        stmt.body,
        checks,
        context === 'invalid' ? 'invalid' : 'function',
      );
    case 'for':
      return checkBody(stmt.body, checks, nested);
    case 'if':
      checkBody(stmt.then, checks, nested);
      if (stmt.else) checkBody(stmt.else, checks, nested);
      return;
    case 'metadata':
      (checks.metadata ??= []).push(stmt);
      return;
    default:
      checkFunctionOutput(stmt, seen, checks.state);
  }
}

/** Only the last statement of a function can return. A second non-final
 * return reports both violations at the same source span. */
function checkReturn(
  span: ASTSourceSpan,
  checks: FunctionChecks,
  context: ReturnContext,
  returned: boolean,
  last: boolean,
): void {
  if (context === 'invalid') return;
  if (context === 'nested') {
    (checks.returnErrors ??= []).push({
      message: 'Nested return blocks are not supported',
      span,
    });
    return;
  }
  if (returned)
    (checks.returnErrors ??= []).push({
      message: 'Function body can contain at most one return block',
      span,
    });
  if (!last)
    (checks.returnErrors ??= []).push({
      message: 'Function return block must be the final statement',
      span,
    });
}
