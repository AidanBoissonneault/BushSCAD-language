import type { ComponentBody, Program, TopLevelStatement } from '@bushscad/ir';
import type { State } from '../core/types.js';
import type { Scope } from '../core/scope.js';
import { registerSketchSegmentNames } from '../sketch/sketch-segment-names.js';
import { defineObjectName } from './object-name-collisions.js';

/** Collect forward references before validation. An export exposes its declaration in
 * the same scope, so it needs neither another program nor a separate anchor walk. */
export function collectTopLevel(
  ast: Program,
  scope: Scope,
  state: State,
): void {
  for (let stmt of ast.statements) {
    while (stmt.kind === 'export') stmt = stmt.statement;
    switch (stmt.kind) {
      case 'var':
      case 'env':
      case 'path':
      case 'surface':
        scope.define(stmt.name, stmt.kind);
        break;
      case 'fontImport':
        scope.define(stmt.name, 'font');
        break;
      case 'shapeImport':
        scope.define(stmt.name, 'shape');
        break;
      case 'fit':
        scope.define(stmt.fitName, 'fit');
        break;
      case 'sketch':
        scope.define(stmt.name, 'sketch');
        registerSketchSegmentNames(stmt.name, stmt.primitive, state);
        break;
      default:
        collectBodyDeclaration(stmt, scope, state);
    }
  }
}

/** Only parts and functions expose nested anchors globally. Reference parts stay private. */
function collectBodyDeclaration(
  stmt: TopLevelStatement,
  scope: Scope,
  state: State,
): void {
  switch (stmt.kind) {
    case 'fn':
    case 'part':
      collectBodyAnchors(stmt.body, state.globalAnchors);
      scope.define(stmt.name, stmt.kind);
      if (stmt.kind === 'part') state.globalParts.add(stmt.name);
      break;
    case 'refPart':
      scope.define(stmt.name, 'component');
      state.globalParts.add(stmt.name);
      break;
    default:
      collectObjectBinding(stmt, scope, state);
  }
}

/** A placed instance competes for the same selector name as a declared object. */
function collectObjectBinding(
  stmt: TopLevelStatement,
  scope: Scope,
  state: State,
): void {
  switch (stmt.kind) {
    case 'obj':
    case 'refObj':
    case 'objCall':
      defineObjectName(stmt.name, stmt.nameSpan ?? stmt.span, scope, state);
      if (stmt.kind === 'obj')
        addObjectAnchors(stmt.anchors, state.globalAnchors, scope);
      break;
    case 'anchor':
      scope.define(stmt.name, 'anchor');
      state.globalAnchors.add(stmt.name);
      break;
    case 'place':
      if (stmt.as) defineObjectName(stmt.as, stmt.span, scope, state);
  }
}

/** Branches own local variables but their anchors must remain visible to external selectors. */
function collectBodyAnchors(
  body: ComponentBody | null | undefined,
  anchors: Set<string>,
): void {
  if (!body) return;
  for (const stmt of body.statements) {
    switch (stmt.kind) {
      case 'obj':
        addObjectAnchors(stmt.anchors, anchors);
        break;
      case 'anchor':
        anchors.add(stmt.name);
        break;
      case 'fn':
      case 'return':
      case 'for':
        collectBodyAnchors(stmt.body, anchors);
        break;
      case 'if':
        collectBodyAnchors(stmt.then, anchors);
        collectBodyAnchors(stmt.else, anchors);
    }
  }
}

/** Only top-level object anchors also introduce a file-scope name. */
function addObjectAnchors(
  declarations: readonly { name: string }[],
  anchors: Set<string>,
  scope?: Scope,
): void {
  for (const anchor of declarations) {
    scope?.define(anchor.name, 'anchor');
    anchors.add(anchor.name);
  }
}
