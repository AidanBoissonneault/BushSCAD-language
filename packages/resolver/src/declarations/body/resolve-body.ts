import type {
  ComponentBody,
  ComponentStatement,
  ForStatement,
  IfStatement,
  PartDecl,
  RefPartDecl,
} from '@bushscad/ir';
import { addError } from '../../core/errors.js';
import { Scope } from '../../core/scope.js';
import type { State } from '../../core/types.js';
import { resolveExpr } from '../../references/expressions.js';
import { resolveFromRef } from '../../references/refs.js';
import { resolveCall } from '../calls.js';
import { resolveMetadataAssignment } from '../metadata.js';
import { defineObjectName } from '../object-name-collisions.js';
import {
  sharedHandlers,
  type StatementHandlers,
} from '../shared-statements.js';
import { createLoopScope } from './loop-scope.js';

/** Each part and reusable component owns its names and permits direct metadata.
 * Nested blocks inherit the component context but not metadata permission. */
export function resolvePart(
  stmt: PartDecl | RefPartDecl,
  scope: Scope,
  state: State,
): void {
  const previous = state.inComponent;
  state.inComponent = true;
  resolveBody(stmt.body, new Scope(scope), state, true);
  state.inComponent = previous;
}

/** Forward references need all names up front. The second pass restores source
 * order when a sketch hands its name to the solid made from it. */
function resolveBody(
  body: ComponentBody,
  scope: Scope,
  state: State,
  allowPartMetadata = false,
): void {
  const hasDeclarations = collectBindings(body, scope, state);
  for (const stmt of body.statements) {
    resolveBodyStmt(stmt, scope, state, allowPartMetadata);
    if (hasDeclarations && isDeclaration(stmt)) bindSymbol(stmt, scope);
  }
}

type Declaration = Exclude<
  Extract<ComponentStatement, { name: string }>,
  { kind: 'joint' }
>;

/** Joint names only become visible after their endpoints resolve. */
function isDeclaration(stmt: ComponentStatement): stmt is Declaration {
  return 'name' in stmt && stmt.kind !== 'joint';
}

/** Placements and fits need forward bindings only. Operation-only blocks
 * can skip the rebinding pass entirely. */
function collectBindings(
  body: ComponentBody,
  scope: Scope,
  state: State,
): boolean {
  let hasDeclarations = false;
  for (const stmt of body.statements) {
    if (stmt.kind === 'fit') scope.define(stmt.fitName, 'fit');
    else if (stmt.kind === 'place') {
      if (stmt.as) defineObjectName(stmt.as, stmt.span, scope, state);
    } else if (isDeclaration(stmt)) {
      bindSymbol(stmt, scope, state);
      hasDeclarations = true;
    }
  }
  return hasDeclarations;
}

/** A declaration can contribute object and anchor names to the same scope. */
function bindSymbol(stmt: Declaration, scope: Scope, initial?: State): void {
  switch (stmt.kind) {
    case 'refPart':
      return scope.define(stmt.name, 'component');
    case 'obj':
    case 'objCall':
    case 'refObj':
      if (initial)
        defineObjectName(stmt.name, stmt.nameSpan ?? stmt.span, scope, initial);
      else scope.define(stmt.name, 'obj');
      if (stmt.kind === 'obj')
        for (const anchor of stmt.anchors) scope.define(anchor.name, 'anchor');
      return;
    default:
      scope.define(stmt.name, stmt.kind);
  }
}

const handlers: StatementHandlers<ComponentStatement> = {
  ...sharedHandlers,
  refPart: resolvePart,
  metadata: resolveMetadataAssignment,
  callStmt: resolveCall,
  return: (stmt, _scope, state) =>
    addError(state, "'return' is only valid inside a function body", stmt.span),
  for: resolveLoop,
  if: resolveBranches,
  plane: (stmt, scope, state) => {
    resolveExpr(stmt.offset, scope, state);
    resolveFromRef(stmt.from, scope, state, stmt.span, resolveExpr);
  },
};

/** Metadata permission is local to this block and must not leak into a branch or loop. */
function resolveBodyStmt<K extends ComponentStatement['kind']>(
  stmt: Extract<ComponentStatement, { kind: K }>,
  scope: Scope,
  state: State,
  allowPartMetadata: boolean,
): void {
  const kind: K = stmt.kind;
  handlers[kind]?.(stmt, scope, state, allowPartMetadata);
}

/** Nested loops inherit an enclosing within clause until that enclosing body ends. */
function resolveLoop(stmt: ForStatement, scope: Scope, state: State): void {
  const loop = createLoopScope(stmt, scope, state);
  const previous = state.inWithinLoop;
  if (stmt.within) state.inWithinLoop = true;
  resolveBody(stmt.body, loop, state);
  state.inWithinLoop = previous;
}

/** Both branches must resolve without seeing declarations in the other one. */
function resolveBranches(stmt: IfStatement, scope: Scope, state: State): void {
  resolveExpr(stmt.condition, scope, state);
  resolveBody(stmt.then, new Scope(scope), state);
  if (stmt.else) resolveBody(stmt.else, new Scope(scope), state);
}
