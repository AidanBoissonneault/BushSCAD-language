import type { ComponentBody, ComponentStatement } from '@bushscad/ir';
import { addError } from '../../core/errors.js';
import { Scope } from '../../core/scope.js';
import type { State } from '../../core/types.js';
import { resolveSurface } from '../../geometry/surface.js';
import { resolveExpr } from '../../references/expressions.js';
import { resolveFromRef } from '../../references/refs.js';
import { recordSelectorAlias } from '../../references/selector-aliases.js';
import { isSelectorNameValue } from '../../references/selector-vars.js';
import { resolveSketch } from '../../sketch/sketch.js';
import { resolveCall } from '../call/resolve-call.js';
import { resolveFor } from '../for/resolve-for.js';
import { resolveFn } from '../functions.js';
import { resolveIf } from '../if/resolve-if.js';
import { resolveMetadataAssignment } from '../metadata.js';
import { defineObjectName } from '../object-name-collisions.js';
import { resolveAnonymousObj, resolveObj } from '../objects.js';
import { resolvePlane } from '../plane/resolve-plane.js';
import { resolvePathDecl } from '../resolve-path-declaration.js';
import { resolvePlace } from '../resolve-place-statement.js';
import { resolveSharedStmt } from '../shared-statements.js';

/** Forward references need all names up front. The second pass restores source
 * order when a sketch hands its name to the solid made from it. */
export function resolveBody(
  body: ComponentBody,
  scope: Scope,
  state: State,
  inComponent: boolean,
  allowPartMetadata = false,
): void {
  const previous = state.inComponent;
  state.inComponent = inComponent;
  for (const stmt of body.statements) {
    // Fits and placement aliases need a forward binding only once.
    if (stmt.kind === 'fit') scope.define(stmt.fitName, 'fit');
    else if (stmt.kind === 'place') {
      if (stmt.as) defineObjectName(stmt.as, stmt.span, scope, state);
    } else bindSymbol(stmt, scope, state);
  }
  for (const stmt of body.statements) {
    if (resolveSharedStmt(stmt, scope, state)) continue;
    resolveBodyStmt(stmt, scope, state, allowPartMetadata);
    bindSymbol(stmt, scope);
  }
  state.inComponent = previous;
}

/** Only the first pass checks object collisions. Rebinding after resolution
 * must never count a declaration as a duplicate of itself. */
function bindSymbol(
  stmt: ComponentStatement,
  scope: Scope,
  initial?: State,
): void {
  switch (stmt.kind) {
    case 'var':
    case 'env':
    case 'sketch':
    case 'surface':
    case 'path':
    case 'fn':
    case 'plane':
    case 'anchor':
      return scope.define(stmt.name, stmt.kind);
    default:
      bindSpecialSymbol(stmt, scope, initial);
  }
}

/** Aliases and object producers use a different symbol kind from their AST tag. */
function bindSpecialSymbol(
  stmt: ComponentStatement,
  scope: Scope,
  initial?: State,
): void {
  switch (stmt.kind) {
    case 'refPart':
      return scope.define(stmt.name, 'component');
    case 'obj':
    case 'objCall':
    case 'refObj':
      break;
    default:
      return;
  }
  if (initial)
    defineObjectName(stmt.name, stmt.nameSpan ?? stmt.span, scope, initial);
  else scope.define(stmt.name, 'obj');
  if (stmt.kind === 'obj')
    for (const anchor of stmt.anchors) scope.define(anchor.name, 'anchor');
}

/** Loops and branches inherit component context, while nested parts need a fresh scope. */
function resolveBodyStmt(
  stmt: ComponentStatement,
  scope: Scope,
  state: State,
  allowPartMetadata: boolean,
): void {
  switch (stmt.kind) {
    case 'refPart':
      return resolveBody(stmt.body, new Scope(scope), state, true, true);
    case 'return':
      return addError(
        state,
        "'return' is only valid inside a function body",
        stmt.span,
      );
    case 'for':
      return resolveFor(stmt, scope, state, resolveBody);
    case 'if':
      return resolveIf(stmt, scope, state, resolveBody);
    case 'metadata':
      return resolveMetadataAssignment(stmt, scope, state, allowPartMetadata);
    case 'place':
      return resolvePlace(stmt, scope, state);
    default:
      return resolveLocalDeclaration(stmt, scope, state);
  }
}

/** Selector names are symbolic references and must bypass ordinary expression lookup. */
function resolveLocalDeclaration(
  stmt: ComponentStatement,
  scope: Scope,
  state: State,
): void {
  switch (stmt.kind) {
    case 'var':
      if (!isSelectorNameValue(stmt.value))
        resolveExpr(stmt.value, scope, state);
      return;
    case 'sketch':
      return resolveSketch(stmt, scope, state);
    case 'surface':
      return resolveSurface(stmt, scope, state);
    case 'path':
      return resolvePathDecl(stmt, scope, state);
    case 'fn':
      return resolveFn(stmt, scope, state);
    case 'plane':
      return resolvePlane(stmt, scope, state);
    case 'anchor':
      resolveFromRef(stmt.point, scope, state, stmt.span, resolveExpr);
      return recordSelectorAlias(stmt.name, stmt.point, scope, state);
    default:
      return resolveBodyOperation(stmt, scope, state);
  }
}
/** Reusable objects have no local anchors. Adapt them here so all object
 * forms share the same operation validation and diagnostic spans. */
function resolveBodyOperation(
  stmt: ComponentStatement,
  scope: Scope,
  state: State,
): void {
  switch (stmt.kind) {
    case 'obj':
      return resolveObj(stmt, scope, state);
    case 'anonymousObj':
      return resolveAnonymousObj(stmt, scope, state);
    case 'objCall':
    case 'callStmt':
      return resolveCall(stmt.call, stmt.span, scope, state);
    case 'refObj':
      return resolveObj(
        {
          kind: 'obj',
          name: stmt.name,
          operation: stmt.operation,
          anchors: [],
          span: stmt.span,
        },
        scope,
        state,
      );
  }
}
