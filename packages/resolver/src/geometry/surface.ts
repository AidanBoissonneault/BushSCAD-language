import type { SurfaceDecl, SurfaceInput, SurfaceOperation } from '@bushscad/ir';
import type { Scope } from '../core/scope.js';
import type { State } from '../core/types.js';
import { addError } from '../core/errors.js';
import { resolveExpr } from '../references/expressions.js';
import { resolveRepeatableFaceRef } from '../references/refs.js';

/**
 * Resolves a surface declaration and validates surface-only references.
 * Open surfaces are not solids. They need a separate symbol path so later
 * operations can reject them where a closed object is required.
 */
export function resolveSurface(
  stmt: SurfaceDecl,
  scope: Scope,
  state: State,
): void {
  resolveSurfaceDeclOperation(stmt.operation, scope, state);
}

/** Resolves one surface-producing operation, including nested surface inputs. */
function resolveSurfaceDeclOperation(
  operation: SurfaceOperation,
  scope: Scope,
  state: State,
): void {
  if (operation.kind === 'fill') {
    resolveRepeatableFaceRef(
      operation.boundary,
      scope,
      state,
      operation.span,
      resolveExpr,
      'fill',
    );
    return;
  }

  resolveSurfaceInput(operation.surface, scope, state, 'offset_surface');
  resolveExpr(operation.distance, scope, state);
}

/** Named inputs must remain open surfaces. Nested inputs validate their
 * own boundaries and distances before the enclosing operation's distance. */
export function resolveSurfaceInput(
  input: SurfaceInput,
  scope: Scope,
  state: State,
  context: string,
): void {
  if (input.kind === 'inlineSurface')
    return resolveSurfaceDeclOperation(input.operation, scope, state);
  if (scope.lookup(input.name) !== 'surface')
    addError(
      state,
      `Undefined surface '${input.name}' in ${context}`,
      input.span,
    );
}
