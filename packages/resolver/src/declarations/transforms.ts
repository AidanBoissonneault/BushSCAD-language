import type {
  MirrorStmt,
  PatternLinearStmt,
  PatternRadialStmt,
  RotateStatement,
  TransformStmt,
} from '@bushscad/ir';
import type { Scope } from '../core/scope.js';
import type { State } from '../core/types.js';
import { resolveExpr } from '../references/expressions.js';
import { resolveFaceRef } from '../references/refs.js';
import { requireTargetObject } from './object-target-validation.js';

/** Both pattern forms report the target first. Linear counts precede spacings,
 * while a radial pattern requires a single usable rotation axis. */
export function resolvePattern(
  stmt: PatternLinearStmt | PatternRadialStmt,
  scope: Scope,
  state: State,
): void {
  requireTargetObject(stmt.target, scope, state, stmt.span, 'pattern');
  if (stmt.kind === 'patternRadial') {
    resolveExpr(stmt.count, scope, state);
    return resolveFaceRef(
      stmt.around,
      scope,
      state,
      stmt.span,
      resolveExpr,
      'revolve-axis',
    );
  }
  resolveExpr(stmt.countX, scope, state);
  if (stmt.countY) resolveExpr(stmt.countY, scope, state);
  resolveExpr(stmt.spacingX, scope, state);
  if (stmt.spacingY) resolveExpr(stmt.spacingY, scope, state);
}

/** World and named mirror planes do not participate in face selector lookup. */
export function resolveMirror(
  stmt: MirrorStmt,
  scope: Scope,
  state: State,
): void {
  requireTargetObject(stmt.target, scope, state, stmt.span, 'mirror');
  if (stmt.across.kind === 'faceRef') {
    resolveFaceRef(stmt.across.ref, scope, state, stmt.span, resolveExpr);
  }
}

/** Standalone and nested rotations share axis rules but report the outer
 * statement's name and span when its target is missing. */
export function resolveTransform(
  stmt: RotateStatement | TransformStmt,
  scope: Scope,
  state: State,
): void {
  requireTargetObject(stmt.target, scope, state, stmt.span, stmt.kind);
  const op = stmt.kind === 'transform' ? stmt.operation : stmt;
  switch (op.kind) {
    case 'translate':
      if (op.x) resolveExpr(op.x, scope, state);
      if (op.y) resolveExpr(op.y, scope, state);
      if (op.z) resolveExpr(op.z, scope, state);
      return;
    case 'scale':
      return resolveExpr(op.factor, scope, state);
    case 'rotate':
      resolveExpr(op.angle, scope, state);
      if (typeof op.around !== 'string') {
        resolveFaceRef(
          op.around,
          scope,
          state,
          stmt.span,
          resolveExpr,
          'revolve-axis',
        );
      }
  }
}
