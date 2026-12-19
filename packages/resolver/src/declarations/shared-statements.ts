import { resolveDefeature } from './defeature/resolve-defeature.js';
import { resolveHeal } from './heal/resolve-heal.js';
import { resolveUse } from './use/resolve-use.js';
import { resolveThread } from './thread/resolve-thread.js';
import { resolveShell } from './shell/resolve-shell.js';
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

export type Statement = TopLevelStatement | ComponentStatement;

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
  shell: resolveShell,
  thread: resolveThread,
  heal: resolveHeal,
  defeature: resolveDefeature,
  use: resolveUse,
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
