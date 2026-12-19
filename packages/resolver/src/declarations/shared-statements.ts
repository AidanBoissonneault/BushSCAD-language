import type { ComponentStatement, TopLevelStatement } from '@bushscad/ir';
import { addError } from '../core/errors.js';
import type { Scope } from '../core/scope.js';
import type { State } from '../core/types.js';
import { resolveExpr } from '../references/expressions.js';
import { resolveJoint } from './joint/resolve-joint.js';
import {
  resolveFaceModifier,
  resolveShapeRepair,
  resolveSolidModifier,
} from './modifiers.js';
import {
  resolveMirror,
  resolvePattern,
  resolveTransform,
} from './transforms.js';

type Statement = TopLevelStatement | ComponentStatement;

type Handlers = {
  [K in Statement['kind']]?: (
    stmt: Extract<Statement, { kind: K }>,
    scope: Scope,
    state: State,
  ) => void;
};

const KNOWN_BUILTIN_LIBRARY_PREFIXES = [
  'std.hardware.',
  'std.printing.',
  'std.machining.',
  'std.cutting.',
];

const handlers: Handlers = {
  fillet: resolveFaceModifier,
  chamfer: resolveFaceModifier,
  draft: resolveFaceModifier,
  shell: resolveSolidModifier,
  thread: resolveSolidModifier,
  heal: resolveShapeRepair,
  defeature: resolveShapeRepair,
  use: (stmt, _scope, state) => {
    if (
      !KNOWN_BUILTIN_LIBRARY_PREFIXES.some((prefix) =>
        stmt.library.startsWith(prefix),
      )
    )
      addError(state, `Unknown built-in library '${stmt.library}'`, stmt.span);
  },
  fit: (stmt, scope) => scope.define(stmt.fitName, 'fit'),
  rotate: resolveTransform,
  patternLinear: resolvePattern,
  patternRadial: resolvePattern,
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
