import { resolveBindingValue } from '../references/expressions.js';
import { resolveCall } from './calls.js';
import {
  resolveTopAnchor,
  resolveTopRefPart,
  resolveTopRefObj,
} from './references/resolve-top-level-references.js';
import { resolveDrawing } from './drawing/resolve-drawing.js';
import { resolveTopPart } from './part/resolve-top-part.js';
import { resolveSharedStmt } from './shared-statements.js';
import type { TopLevelStatement } from '@bushscad/ir';
import type { Scope } from '../core/scope.js';
import type { State } from '../core/types.js';
import { resolveFn } from './functions.js';
import { resolveAnonymousObj, resolveObj } from './objects.js';
import { resolveSketch } from '../sketch/sketch.js';
import { resolveSurface } from '../geometry/surface.js';
import { resolvePlace as resolvePlaceStatement } from './resolve-place-statement.js';
import { resolvePathDecl } from './resolve-path-declaration.js';

type Handlers = {
  [K in TopLevelStatement['kind']]?: (
    stmt: Extract<TopLevelStatement, { kind: K }>,
    scope: Scope,
    state: State,
  ) => void;
};
const HANDLERS: Handlers = {
  var: (stmt, scope, state) => resolveBindingValue(stmt.value, scope, state),
  sketch: resolveSketch,
  surface: resolveSurface,
  path: resolvePathDecl,
  obj: resolveObj,
  anonymousObj: resolveAnonymousObj,
  objCall: resolveCall,
  place: resolvePlaceStatement,
  anchor: resolveTopAnchor,
  refPart: resolveTopRefPart,
  refObj: resolveTopRefObj,
  drawing: resolveDrawing,
  part: resolveTopPart,
  fn: resolveFn,
};

/** Shared operations must validate identically in a body and at file scope. */
export function resolveTopStmt<K extends TopLevelStatement['kind']>(
  stmt: Extract<TopLevelStatement, { kind: K }>,
  scope: Scope,
  state: State,
): void {
  if (resolveSharedStmt(stmt, scope, state)) return;
  const kind: K = stmt.kind;
  HANDLERS[kind]?.(stmt, scope, state);
}
