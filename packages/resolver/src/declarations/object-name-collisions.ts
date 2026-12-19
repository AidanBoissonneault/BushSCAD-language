import type { ASTSourceSpan, ComponentStatement } from '@bushscad/ir';
import { addError } from '../core/errors.js';
import type { Scope } from '../core/scope.js';
import type { State } from '../core/types.js';

/** Geometry selectors require one owner for each object or placed alias. */
export function defineObjectName(
  name: string,
  span: ASTSourceSpan,
  scope: Scope,
  state: State,
): void {
  if (!scope.defineObject(name)) {
    reportDuplicateObjectName(name, span, state);
  }
}

/** Function bodies resolve lazily, so check their output names without
 * publishing any of their local declarations in the surrounding scope. */
export function checkFunctionOutput(
  stmt: ComponentStatement,
  seen: Set<string>,
  state: State,
): void {
  switch (stmt.kind) {
    case 'obj':
    case 'objCall':
    case 'refObj':
      return recordOutput(stmt.name, stmt.nameSpan ?? stmt.span, seen, state);
    case 'place':
      if (stmt.as) recordOutput(stmt.as, stmt.span, seen, state);
  }
}

function recordOutput(
  name: string,
  span: ASTSourceSpan,
  seen: Set<string>,
  state: State,
): void {
  if (seen.has(name)) reportDuplicateObjectName(name, span, state);
  else seen.add(name);
}

/** Reports a duplicate name found by either scope collection or body scanning. */
function reportDuplicateObjectName(
  name: string,
  span: ASTSourceSpan,
  state: State,
): void {
  addError(state, `Duplicate object name '${name}'`, span);
}
