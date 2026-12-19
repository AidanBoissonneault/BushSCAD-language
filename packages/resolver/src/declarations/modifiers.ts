import type {
  ChamferDetail,
  DefeatureDecl,
  DraftDetail,
  FilletDetail,
  HealDecl,
  ShellDetail,
  ThreadDetail,
} from '@bushscad/ir';
import { addError } from '../core/errors.js';
import type { Scope } from '../core/scope.js';
import type { State } from '../core/types.js';
import { resolveExpr } from '../references/expressions.js';
import { resolveRepeatableFaceRef } from '../references/refs.js';
import { requireTargetObject } from './object-target-validation.js';

/** Each selector member must satisfy the modifier's topology rules. The
 * dimension belongs to the statement and is checked once after all members. */
export function resolveFaceModifier(
  stmt: FilletDetail | ChamferDetail | DraftDetail,
  scope: Scope,
  state: State,
): void {
  resolveRepeatableFaceRef(
    stmt.target,
    scope,
    state,
    stmt.span,
    resolveExpr,
    stmt.kind,
  );
  switch (stmt.kind) {
    case 'fillet':
      return resolveExpr(stmt.radius, scope, state);
    case 'chamfer':
      return resolveExpr(stmt.offset, scope, state);
    case 'draft':
      return resolveExpr(stmt.angle, scope, state);
  }
}

/** Report target errors first, then check every dimension even if the target is missing. */
export function resolveSolidModifier(
  stmt: ShellDetail | ThreadDetail,
  scope: Scope,
  state: State,
): void {
  requireTargetObject(stmt.target, scope, state, stmt.span, stmt.kind);
  if (stmt.kind === 'shell') return resolveExpr(stmt.thickness, scope, state);
  resolveExpr(stmt.diameter, scope, state);
  resolveExpr(stmt.pitch, scope, state);
  if (stmt.length) resolveExpr(stmt.length, scope, state);
  if (stmt.angle) resolveExpr(stmt.angle, scope, state);
}

/** Repair operations allow an implicit shape. An explicit target only needs
 * a binding, since imported shapes may still need repair before solid use. */
export function resolveShapeRepair(
  stmt: HealDecl | DefeatureDecl,
  scope: Scope,
  state: State,
): void {
  if (stmt.target && scope.lookup(stmt.target) === null) {
    addError(
      state,
      `Undefined shape '${stmt.target}' in ${stmt.kind}`,
      stmt.span,
    );
  }
  resolveExpr(
    stmt.kind === 'heal' ? stmt.tolerance : stmt.threshold,
    scope,
    state,
  );
}
