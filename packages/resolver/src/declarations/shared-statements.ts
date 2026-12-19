import { addError } from '../core/errors.js';
import { isKnownBuiltinLibrary } from './resolve-path-declaration.js';
import { requireTargetObject } from './object-target-validation.js';
import { resolveDefeature } from './defeature/resolve-defeature.js';
import { resolveHeal } from './heal/resolve-heal.js';
import type { ComponentStatement, TopLevelStatement } from '@bushscad/ir';
import type { Scope } from '../core/scope.js';
import type { State } from '../core/types.js';
import { resolveExpr } from '../references/expressions.js';
import { resolveChamferDetail } from './chamfer/resolve-chamfer.js';
import { resolveDraftDetail } from './draft/resolve-draft.js';
import { resolveFilletDetail } from './fillet/resolve-fillet.js';
import { resolvePatternLinear } from './pattern-linear/resolve-pattern-linear.js';
import { resolvePatternRadial } from './pattern-radial/resolve-pattern-radial.js';
import { resolveMirror } from './mirror/resolve-mirror.js';
import { resolveRotate } from './rotate/resolve-rotate.js';
import { resolveTransform } from './transform/resolve-transform.js';
import { resolveJoint } from './joint/resolve-joint.js';

type Statement = TopLevelStatement | ComponentStatement;

type Handlers = {
  [K in Statement['kind']]?: (
    stmt: Extract<Statement, { kind: K }>,
    scope: Scope,
    state: State,
  ) => void;
};

const handlers: Handlers = {
  fillet: resolveFilletDetail,
  chamfer: resolveChamferDetail,
  draft: resolveDraftDetail,
  shell: resolveTargetDimensions,
  thread: resolveTargetDimensions,
  heal: resolveHeal,
  defeature: resolveDefeature,
  use: (stmt, _scope, state) => {
    if (!isKnownBuiltinLibrary(stmt.library))
      addError(state, `Unknown built-in library '${stmt.library}'`, stmt.span);
  },
  fit: (stmt, scope) => scope.define(stmt.fitName, 'fit'),
  rotate: resolveRotate,
  patternLinear: resolvePatternLinear,
  patternRadial: resolvePatternRadial,
  mirror: resolveMirror,
  transform: resolveTransform,
  assert: (stmt, scope, state) => resolveExpr(stmt.condition, scope, state),
  joint: resolveJoint,
};

/** A handled operation skips scope-specific dispatch and local name rebinding. */
export function resolveSharedStmt<K extends Statement['kind']>(
  stmt: Extract<Statement, { kind: K }>,
  scope: Scope,
  state: State,
): boolean {
  const kind: K = stmt.kind;
  const resolver = handlers[kind];
  if (!resolver) return false;
  resolver(stmt, scope, state);
  return true;
}

/** Report target errors first, then check every dimension even if the target is missing. */
function resolveTargetDimensions(
  stmt: Extract<Statement, { kind: 'shell' | 'thread' }>,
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
