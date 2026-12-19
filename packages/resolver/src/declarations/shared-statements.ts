import type { ComponentStatement, TopLevelStatement } from '@bushscad/ir';
import { addError } from '../core/errors.js';
import type { Scope } from '../core/scope.js';
import type { State } from '../core/types.js';
import { resolveBindingValue, resolveExpr } from '../references/expressions.js';
import { resolveSketch } from '../sketch/sketch.js';
import { resolveSurface } from '../geometry/surface.js';
import { resolveCall } from './calls.js';
import { resolveFn } from './functions.js';
import { resolveAnchor, resolveAnonymousObj, resolveObj } from './objects.js';
import { resolvePlace } from './resolve-place-statement.js';
import { resolvePathDecl } from './resolve-path-declaration.js';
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

export type StatementHandlers<S extends Statement> = {
  [K in S['kind']]?: (
    stmt: Extract<S, { kind: K }>,
    scope: Scope,
    state: State,
    allowPartMetadata: boolean,
  ) => void;
};

const KNOWN_BUILTIN_LIBRARY_PREFIXES = [
  'std.hardware.',
  'std.printing.',
  'std.machining.',
  'std.cutting.',
];

/** Shared entries validate operands. Only the surrounding scope can decide
 * which declarations should be prebound or rebound in source order. */
export const sharedHandlers = {
  var: (stmt, scope, state) => resolveBindingValue(stmt.value, scope, state),
  sketch: resolveSketch,
  surface: resolveSurface,
  path: resolvePathDecl,
  obj: resolveObj,
  refObj: resolveObj,
  anonymousObj: resolveAnonymousObj,
  objCall: resolveCall,
  place: resolvePlace,
  anchor: resolveAnchor,
  fn: resolveFn,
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
} satisfies StatementHandlers<Statement>;
