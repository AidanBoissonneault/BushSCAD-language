import type { ASTSourceSpan } from '@bushscad/ir';
import type { Scope } from '../core/scope.js';
import type { State } from '../core/types.js';
import { addError } from '../core/errors.js';

/** Indexed instances share their base binding. A local surface shadows even a global solid. */
export function requireTargetObject(
  target: string,
  scope: Scope,
  state: State,
  span: ASTSourceSpan,
  context: string,
): void {
  const baseTarget = target.replace(/\[\d+\]$/, '');
  const kind = scope.lookup(baseTarget);
  if (kind === 'surface') {
    addError(
      state,
      `Open surface '${baseTarget}' cannot be used as a solid object in ${context}`,
      span,
    );
  } else if (kind === null && !state.globalParts.has(baseTarget)) {
    addError(state, `Undefined object '${baseTarget}' in ${context}`, span);
  }
}
