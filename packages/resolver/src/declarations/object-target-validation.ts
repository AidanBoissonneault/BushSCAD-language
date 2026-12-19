import type { ASTSourceSpan } from '@bushscad/ir';
import type { Scope } from '../core/scope.js';
import type { State } from '../core/types.js';
import { addError } from '../core/errors.js';

const INDEX_SUFFIX = /\[\d+\]$/;

/** Indexed instances share their base binding. A local surface shadows even a global solid. */
export function requireTargetObject(
  target: string,
  scope: Scope,
  state: State,
  span: ASTSourceSpan,
  context: string,
): void {
  const index = target.endsWith(']') ? target.search(INDEX_SUFFIX) : -1;
  const baseTarget = index < 0 ? target : target.slice(0, index);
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
